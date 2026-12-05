import { createElement } from "../components/createElement.js";
import { getState } from "../state/state.js";
import { routes } from "./newRoutes.js";
import { track } from "../services/activity/metrics.js";
import { getCurrentNavigationSignal } from "./navigate.js";
import { parseAppLocation } from "./location.js";
import { RouterError } from "./errors.js";

export type RouteParams = Record<string, string | undefined>;
export type ParsedQuery = Record<string, string>;
export interface RouteContext {
  path: string;
  search: string;
  query: ParsedQuery;
  fullPath: string;
  params: RouteParams;
  route: Route;
  signal: AbortSignal;
}
export type MiddlewareFn = (context: RouteContext) => Promise<boolean | string | void> | boolean | string | void;
export type HookFn = MiddlewareFn;
export type RenderFunction = (auth: boolean, ...args: any[]) => Promise<void> | void;
export interface Route {
  path: string;
  component: () => Promise<Record<string, any>>;
  functionName?: string;
  middleware?: MiddlewareFn[];
  beforeEnter?: HookFn;
  afterEnter?: HookFn;
}
export interface CompiledRoute { route: Route; regex: RegExp; paramNames: string[]; cacheKey: string }
export type MiddlewareResult = { type: "abort" } | { type: "redirect"; target: string } | { type: "allow" };
export type RenderResult =
  | { status: "rendered"; path: string; params: RouteParams; query: ParsedQuery; search: string; route: Route }
  | { status: "not-found"; path: string }
  | { status: "aborted"; path: string }
  | { status: "redirect"; redirect: string }
  | { status: "error"; path?: string; error?: unknown };

interface CachedRender {
  render: (auth: boolean, params: RouteParams, container: HTMLElement, context: RouteContext) => Promise<void> | void;
  lastUsed: number;
}

const CACHE_LIMIT = 24;
const MIDDLEWARE_TIMEOUT_MS = 5000;
const routeCache = getState("routeCache") instanceof Map
  ? getState("routeCache") as Map<string, CachedRender>
  : new Map<string, CachedRender>();

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileRoute(route: Route): CompiledRoute {
  const segments = route.path.split("/").filter(Boolean);
  const paramNames: string[] = [];
  const pattern = segments.map((segment) => {
    if (segment.startsWith("*")) {
      paramNames.push(segment.slice(1));
      return "(.*)";
    }
    if (segment.startsWith(":")) {
      paramNames.push(segment.slice(1));
      return "([^/]+)";
    }
    return escapeRegex(segment);
  }).join("/");
  return {
    route,
    regex: route.path === "/" ? /^\/$/ : new RegExp(`^/${pattern}$`),
    paramNames,
    cacheKey: route.path
  };
}

function routeSpecificity(route: Route): number {
  const segments = route.path.split("/").filter(Boolean);
  return segments.reduce((score, segment) => score + (segment.startsWith("*") ? 1 : segment.startsWith(":") ? 10 : 100), 0) + segments.length;
}

const compiledRoutes: CompiledRoute[] = (routes as Route[])
  .slice()
  .sort((a, b) => routeSpecificity(b) - routeSpecificity(a))
  .map(compileRoute);

function matchCompiledRoute(path: string): { route: Route; params: RouteParams } | null {
  for (const compiled of compiledRoutes) {
    const match = path.match(compiled.regex);
    if (!match) continue;
    const params: RouteParams = {};
    compiled.paramNames.forEach((name, index) => {
      const raw = match[index + 1];
      if (raw === undefined) return;
      try { params[name] = decodeURIComponent(raw); } catch { params[name] = raw; }
    });
    return { route: compiled.route, params };
  }
  return null;
}

function parseQuery(search: string): ParsedQuery {
  const query: ParsedQuery = {};
  if (!search) return query;
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  for (const [key, value] of params.entries()) query[key] = value;
  return query;
}

function trimRouteCache(): void {
  if (routeCache.size <= CACHE_LIMIT) return;
  const oldest = [...routeCache.entries()].sort((a, b) => a[1].lastUsed - b[1].lastUsed)[0];
  if (oldest) routeCache.delete(oldest[0]);
}

function invokeRender(renderFn: RenderFunction, auth: boolean, params: RouteParams, container: HTMLElement, context: RouteContext): Promise<void> | void {
  return Object.keys(params).length
    ? renderFn(auth, params, container, context)
    : renderFn(auth, container, context);
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(() => reject(new RouterError("MIDDLEWARE_TIMEOUT", `${label} timed out after ${ms}ms`)), ms);
      })
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function runMiddleware(route: Route, context: RouteContext): Promise<MiddlewareResult> {
  for (const middleware of route.middleware || []) {
    let result: boolean | string | void;
    try {
      result = await withTimeout(Promise.resolve(middleware(context)), MIDDLEWARE_TIMEOUT_MS, `Middleware for '${route.path}'`);
    } catch (error) {
      throw error instanceof RouterError ? error : new RouterError("RENDER", "Middleware execution failed", error);
    }
    if (result === false) return { type: "abort" };
    if (typeof result === "string") return { type: "redirect", target: result };
    if (context.signal.aborted) return { type: "abort" };
  }
  return { type: "allow" };
}

function renderError(container: HTMLElement, message: string): void {
  container.replaceChildren(createElement("h1", { class: "error-heading" }, [message]));
}

export async function render(rawPath: string, contentContainer: HTMLElement | null): Promise<RenderResult> {
  if (!contentContainer) throw new RouterError("RENDER", "Router received no content container.");

  let location;
  try { location = parseAppLocation(rawPath); }
  catch (error) {
    renderError(contentContainer, "400 Bad Request");
    return { status: "error", error: new RouterError("BAD_REQUEST", "Invalid route location", error) };
  }

  const matched = matchCompiledRoute(location.path);
  if (!matched) {
    track("route_not_found", { path: location.path, search: location.search });
    renderError(contentContainer, "404 Not Found");
    return { status: "not-found", path: location.path };
  }

  const context: RouteContext = {
    path: location.path,
    search: location.search,
    query: parseQuery(location.search),
    fullPath: location.fullPath,
    params: matched.params,
    route: matched.route,
    signal: getCurrentNavigationSignal()
  };

  const middlewareResult = await runMiddleware(matched.route, context);
  if (context.signal.aborted) return { status: "aborted", path: location.path };
  if (middlewareResult.type === "abort") return { status: "aborted", path: location.path };
  if (middlewareResult.type === "redirect") return { status: "redirect", redirect: middlewareResult.target };

  if (typeof matched.route.beforeEnter === "function") {
    const hookResult = await matched.route.beforeEnter(context);
    if (context.signal.aborted) return { status: "aborted", path: location.path };
    if (hookResult === false) return { status: "aborted", path: location.path };
    if (typeof hookResult === "string") return { status: "redirect", redirect: hookResult };
  }

  const staging = document.createElement("div");
  staging.setAttribute("data-route-staging", "true");
  const startTime = performance.now();
  const state = getState() || {};
  const auth = Boolean(state.auth?.isAuthenticated || state.auth?.accessToken || state.token);

  try {
    let cached = routeCache.get(matched.route.path);
    if (cached) {
      cached.lastUsed = Date.now();
      await cached.render(auth, matched.params, staging, context);
    } else {
      const module = await matched.route.component();
      const exportName = matched.route.functionName || "default";
      const renderFn: RenderFunction = module[exportName] || module.default;
      if (typeof renderFn !== "function") {
        throw new RouterError("MODULE_LOAD", `Export '${exportName}' not found in component module.`);
      }
      await invokeRender(renderFn, auth, matched.params, staging, context);
      routeCache.set(matched.route.path, {
        render: (freshAuth, freshParams, container, freshContext) =>
          invokeRender(renderFn, freshAuth, freshParams, container, freshContext),
        lastUsed: Date.now()
      });
      trimRouteCache();
    }

    if (context.signal.aborted) return { status: "aborted", path: location.path };
    contentContainer.replaceChildren(...Array.from(staging.childNodes));

    track("route_render_time", { path: location.path, duration_ms: Math.round(performance.now() - startTime) });
    if (typeof matched.route.afterEnter === "function") await matched.route.afterEnter(context);
    return { status: "rendered", path: location.path, params: matched.params, query: context.query, search: location.search, route: matched.route };
  } catch (error) {
    const routerError = error instanceof RouterError ? error : new RouterError("RENDER", "Route execution failed", error);
    track("route_render_error", { path: location.path, code: routerError.code, error: routerError.message });
    renderError(contentContainer, routerError.code === "MODULE_LOAD" ? "500 Internal Error" : "500 Internal Error");
    return { status: "error", path: location.path, error: routerError };
  }
}

export function safeArgBuilder(match: RegExpMatchArray | null): string[] {
  return match ? match.slice(1).filter((value): value is string => value !== undefined) : [];
}
