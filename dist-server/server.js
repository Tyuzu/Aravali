import http from "node:http";
import https from "node:https";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;

  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;

    const separator = trimmed.indexOf("=");
    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();

    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(path.join(rootDir, ".env"));

const backendTarget = process.env.BACKEND_TARGET ||
  `http://localhost:${process.env.PORT || 4000}`;

let backendUrl;
try {
  backendUrl = new URL(backendTarget);
} catch {
  console.error(`Invalid BACKEND_TARGET: ${backendTarget}`);
  process.exit(1);
}

const proxyPaths = ["/api/v1", "/ws", "/static"];

const apps = [
  { name: "baitos", dir: "dist/baitos", port: 3001 },
  { name: "events", dir: "dist/events", port: 3002 },
  { name: "farms", dir: "dist/farms", port: 3003 },
  { name: "places", dir: "dist/places", port: 3004 },
  { name: "social", dir: "dist/social", port: 3005 },
  { name: "admin", dir: "dist/admin", port: 3006 },
  { name: "chats", dir: "dist/chats", port: 3007 },
  { name: "delivery", dir: "dist/delivery", port: 3008 },
  { name: "main", dir: "dist/main", port: 3009 },
  { name: "maps", dir: "dist/maps", port: 3010 },
  { name: "music", dir: "dist/music", port: 3011 },
  { name: "pay", dir: "dist/pay", port: 3012 },
  { name: "storefront", dir: "dist/storefront", port: 3014 },
];

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
};

function sendFile(req, res, filePath) {
  const extension = path.extname(filePath).toLowerCase();
  res.setHeader("Content-Type", mimeTypes[extension] || "application/octet-stream");
  const isHashedAsset = /[.-][A-Za-z0-9_-]{6,}\.(?:js|mjs|css|png|jpe?g|gif|svg|webp|woff2?|ttf)$/i.test(filePath);
  res.setHeader("Cache-Control", extension === ".html"
    ? "no-cache, no-store, must-revalidate"
    : isHashedAsset
      ? "public, max-age=31536000, immutable"
      : "public, max-age=3600");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method === "HEAD") {
    res.setHeader("Content-Length", statSync(filePath).size);
    res.end();
    return;
  }

  const stream = createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500);
    res.end("Internal Server Error");
  });
  stream.pipe(res);
}

function createSpaServer(app) {
  const distCandidates = [
    path.resolve(rootDir, app.dir),
    path.resolve(rootDir, "..", "front", app.dir),
  ];
  const distDir = distCandidates.find((candidate) => existsSync(path.join(candidate, "index.html"))) || distCandidates[0];
  const indexPath = path.join(distDir, "index.html");

  if (!existsSync(indexPath)) {
    console.error(`[${app.name}] Missing ${indexPath}`);
  }

  const server = http.createServer((req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
    } catch {
      res.writeHead(400);
      res.end("Bad Request");
      return;
    }

    if (isProxyPath(pathname)) {
      proxyHttp(req, res);
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405, { Allow: "GET, HEAD" });
      res.end("Method Not Allowed");
      return;
    }

    const relativePath = pathname.replace(/^\/+/, "");
    const requestedPath = path.resolve(distDir, relativePath);

    if (requestedPath !== distDir && !requestedPath.startsWith(`${distDir}${path.sep}`)) {
      res.writeHead(403);
      res.end("Forbidden");
      return;
    }

    let filePath = requestedPath;
    if (relativePath === "") {
      filePath = indexPath;
    } else if (existsSync(filePath) && statSync(filePath).isFile()) {
      // Serve the real static file.
    } else {
      const hasExtension = path.extname(relativePath) !== "";
      const acceptsHtml = (req.headers.accept || "").includes("text/html");

      if (hasExtension) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" });
        res.end("Not Found");
        return;
      }

      if (!acceptsHtml) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }

      filePath = indexPath;
    }

    if (!existsSync(filePath)) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    sendFile(req, res, filePath);
  });

  proxyUpgrade(server);
  return server;
}

function proxyHttp(req, res) {
  const targetPath = `${req.url || "/"}`;
  const headers = { ...req.headers };
  headers.host = backendUrl.host;
  headers["x-forwarded-host"] = req.headers.host || "";
  headers["x-forwarded-proto"] = req.socket.encrypted ? "https" : "http";

  const options = {
    protocol: backendUrl.protocol,
    hostname: backendUrl.hostname,
    port: backendUrl.port || undefined,
    method: req.method,
    path: `${backendUrl.pathname.replace(/\/$/, "")}${targetPath}`,
    headers,
    rejectUnauthorized: false,
  };

  const transport = backendUrl.protocol === "https:" ? https : http;
  const proxyReq = transport.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
    proxyRes.pipe(res);
  });

  proxyReq.on("error", (error) => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    }
    res.end(`Bad Gateway: ${error.message}`);
  });

  req.pipe(proxyReq);
}

function proxyUpgrade(server) {
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", "http://localhost");
    if (!proxyPaths.includes(url.pathname) &&
        !proxyPaths.some((prefix) => url.pathname.startsWith(`${prefix}/`))) {
      socket.destroy();
      return;
    }

    const targetPort = backendUrl.port || (backendUrl.protocol === "https:" ? 443 : 80);
    const transport = backendUrl.protocol === "https:" ? https : http;
    const headers = { ...req.headers, host: backendUrl.host };

    const proxyReq = transport.request({
      protocol: backendUrl.protocol,
      hostname: backendUrl.hostname,
      port: targetPort,
      method: "GET",
      path: `${backendUrl.pathname.replace(/\/$/, "")}${req.url || "/"}`,
      headers,
      rejectUnauthorized: false,
    });

    proxyReq.on("upgrade", (proxyRes, proxySocket, proxyHead) => {
      let response = `HTTP/1.1 ${proxyRes.statusCode} ${proxyRes.statusMessage || "Switching Protocols"}\r\n`;
      for (let i = 0; i < proxyRes.rawHeaders.length; i += 2) {
        response += `${proxyRes.rawHeaders[i]}: ${proxyRes.rawHeaders[i + 1]}\r\n`;
      }
      response += "\r\n";

      socket.write(response);
      if (proxyHead.length) proxySocket.write(proxyHead);
      if (head.length) proxySocket.write(head);

      proxySocket.pipe(socket);
      socket.pipe(proxySocket);
      proxySocket.on("error", () => socket.destroy());
      socket.on("error", () => proxySocket.destroy());
    });

    proxyReq.on("response", (proxyRes) => {
      proxyRes.resume();
      socket.destroy();
    });

    proxyReq.on("error", () => socket.destroy());
    proxyReq.end();
  });
}

function isProxyPath(pathname) {
  return proxyPaths.some((prefix) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`));
}

for (const app of apps) {
  const envPort = process.env[`PORT_${app.name.toUpperCase()}`];
  const port = envPort ? Number(envPort) : app.port;

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`[${app.name}] Invalid port: ${envPort}`);
    continue;
  }

  const server = createSpaServer(app);
  server.on("error", (error) => {
    console.error(`[${app.name}] Port ${port} error: ${error.message}`);
  });
  server.listen(port, "0.0.0.0", () => {
    console.log(`${app.name.padEnd(7)} http://localhost:${port}`);
  });
}
