export type RouteParams = Record<string, string | undefined>;
export type ParsedQuery = Record<string, string>;
export type GuardResult = true | false | string;

export interface CompiledRoutePattern {
  regex: RegExp;
  paramNames: string[];
  score: number;
}

export function normalizeRoutePath(path?: string | null): string {
  let value = String(path || "/").trim();
  if (!value) {
    return "/";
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

export function escapeRouteRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&");
}

export function compileRoutePattern(routePath: string): CompiledRoutePattern {
  const normalized = normalizeRoutePath(routePath);
  if (normalized === "/") {
    return { regex: /^\/$/, paramNames: [], score: 1000 };
  }

  const paramNames: string[] = [];
  let score = 0;
  const pattern = normalized
    .replace(/^\/+/, "")
    .split("/")
    .map((segment) => {
      if (segment.startsWith("*")) {
        paramNames.push(segment.slice(1));
        score += 1;
        return "(.*)";
      }
      if (segment.startsWith(":")) {
        paramNames.push(segment.slice(1));
        score += 10;
        return "([^/]+)";
      }
      score += 100;
      return escapeRouteRegex(segment);
    })
    .join("/");

  return { regex: new RegExp(`^/${pattern}$`), paramNames, score };
}

export function matchRoutePattern(routePath: string, currentPath: string): RouteParams | null {
  const { regex, paramNames } = compileRoutePattern(routePath);
  const match = normalizeRoutePath(currentPath).match(regex);
  if (!match) {
    return null;
  }

  const params: RouteParams = {};
  paramNames.forEach((name, index) => {
    const raw = match[index + 1];
    if (raw === undefined) {
      params[name] = undefined;
      return;
    }
    try {
      params[name] = decodeURIComponent(raw);
    } catch {
      params[name] = raw;
    }
  });
  return params;
}

export function parseRouteQuery(search: string): ParsedQuery {
  const query: ParsedQuery = {};
  if (!search) {
    return query;
  }
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  for (const [key, value] of params.entries()) {
    query[key] = value;
  }
  return query;
}

export function classifyGuardResult(
  result: GuardResult
): { type: "allow" } | { type: "abort" } | { type: "redirect"; target: string } {
  if (result === false) {
    return { type: "abort" };
  }
  if (typeof result === "string") {
    return { type: "redirect", target: result };
  }
  return { type: "allow" };
}

export function getRouteIdentity(routePath: string, params: RouteParams, pathname: string): string {
  const parameterized = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${encodeURIComponent(value || "")}`)
    .join("&");
  return parameterized ? `${routePath}?${parameterized}` : `${routePath}|${pathname}`;
}
