export interface AppLocation {
  mode: "hash" | "history";
  path: string;
  search: string;
  hash: string;
  fullPath: string;
  browserTarget: string;
}

export function normalizeRoutePath(rawPath?: string | null): string {
  let value = String(rawPath || "/").trim();
  if (!value) {
    value = "/";
  }
  if (value.startsWith("#/")) {
    value = value.slice(1);
  }
  if (!value.startsWith("/")) {
    value = `/${value}`;
  }

  const hashIndex = value.indexOf("#");
  if (hashIndex >= 0) {
    value = value.slice(0, hashIndex);
  }

  const queryIndex = value.indexOf("?");
  if (queryIndex >= 0) {
    value = value.slice(0, queryIndex);
  }

  value = value.replace(/\/+/g, "/") || "/";
  if (value.length > 1) {
    value = value.replace(/\/+$/, "");
  }
  return value || "/";
}

export function parseAppLocation(rawLocation?: string | null): AppLocation {
  let value = String(rawLocation || "/").trim();
  if (!value) {
    value = "/";
  }

  let mode: "hash" | "history" = "history";
  if (value.startsWith("#/")) {
    mode = "hash";
    value = value.slice(1);
  }

  if (!value.startsWith("/")) {
    value = `/${value}`;
  }

  const hashIndex = value.indexOf("#");
  const routeHash = hashIndex >= 0 ? value.slice(hashIndex) : "";
  const beforeHash = hashIndex >= 0 ? value.slice(0, hashIndex) : value;

  const queryIndex = beforeHash.indexOf("?");
  const pathname = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const search = queryIndex >= 0 ? beforeHash.slice(queryIndex) : "";
  const path = normalizeRoutePath(pathname);

  const fullPath = path + search;
  const browserTarget = mode === "hash" ? `#${fullPath}` : fullPath;

  return { mode, path, search, hash: routeHash, fullPath, browserTarget };
}

export function toBrowserTarget(
  target?: string | null,
  mode: "hash" | "history" = "history"
): string {
  const parsed = parseAppLocation(target);
  if (String(target || "").startsWith("#/")) {
    return String(target);
  }
  return mode === "hash" ? `#${parsed.fullPath}` : parsed.fullPath;
}

export function isExternalOrSpecialTarget(target: string): boolean {
  if (/^(?:mailto:|tel:|javascript:)/i.test(target)) {
    return true;
  }
  try {
    return new URL(target, window.location.href).origin !== window.location.origin;
  } catch {
    return true;
  }
}
