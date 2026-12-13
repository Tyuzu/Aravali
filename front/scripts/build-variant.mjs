import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

const variant = String(process.argv[2] || "")
  .trim()
  .toLowerCase();

const supportedVariants = [
  "farms",
  "baitos",
  "events",
  "places",
  "social",
  "chat",
  "chats",
  "delivery",
  "admin",
  "reporting",
  "storefront",
  "pay",
  "music",
  "maps",
];

if (!supportedVariants.includes(variant)) {
  console.error(`Usage: node scripts/build-variant.mjs <${supportedVariants.join("|")}>`);
  process.exit(1);
}

const outputVariant = variant === "chat" ? "chats" : variant === "reporting" ? "admin" : variant;
const buildId = createHash("sha256")
  .update(`${outputVariant}:${Date.now()}:${process.env.GITHUB_SHA || process.pid}`)
  .digest("hex")
  .slice(0, 16);

const npmCli = String(process.env.npm_execpath || "").trim();

/**
 * @param {string} command
 * @param {readonly string[]} args
 * @returns {Promise<void>}
 */
function run(command, args) {
  /** @type {Promise<void>} */
  const promise = new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      stdio: "inherit",
      env: {
        ...process.env,
        VITE_APP_VARIANT: outputVariant,
        PWA_BUILD_ID: buildId,
      },
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} ${args.join(" ")} exited with code ${code}`));
      }
    });
  });

  return promise;
}

/**
 * @param {readonly string[]} args
 * @returns {Promise<void>}
 */
function runNpm(args) {
  if (!npmCli) {
    throw new Error("npm_execpath is unavailable; run this script through an npm script.");
  }
  return run(process.execPath, [npmCli, ...args]);
}

try {
  await runNpm(["run", "generate-sitemap"]);
  await runNpm(["exec", "--", "vite", "build", "--mode", "production"]);
  await run(process.execPath, [
    "--experimental-strip-types",
    "scripts/generate-manifest.ts",
    outputVariant,
    `dist/${outputVariant}`,
  ]);
  await run(process.execPath, [
    "scripts/generate-service-worker.mjs",
    outputVariant,
    `dist/${outputVariant}`,
  ]);
  console.log(`Built ${variant} frontend into dist/${outputVariant} (${buildId})`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
