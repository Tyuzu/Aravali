import { createElement } from "../components/createElement.js";
import { getState } from "../state/state.js";
import { getRoutes } from "./newRoutes.js";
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
export type MiddlewareFn = (context: RouteContext) => Promise<GuardResult> | GuardResult;
export type GuardResult = true | false | string;
export type HookResult = GuardResult;
export type LifecycleFn = (context: RouteContext) => Promise<void> | void;
export type BeforeEnterFn = (context: RouteContext) => Promise<HookResult> | HookResult;
export type ParamRenderFunction = (
  auth: boolean,
  params: RouteParams,
  container: HTMLElement,
  context: RouteContext
) => Promise<void> | void;

export type ContainerRenderFunction = (
  auth: boolean,
  container: HTMLElement,
  context: RouteContext
) => Promise<void> | void;

export type SimpleContainerRenderFunction = (container: HTMLElement) => Promise<void> | void;

export type RenderFunction =
  | ParamRenderFunction
  | ContainerRenderFunction
  | SimpleContainerRenderFunction;
export interface Route {
  path: string;
  component: () => Promise<unknown>;
  functionName?: string;
  meta?: Record<string, unknown>;
  middleware?: MiddlewareFn[];
  beforeEnter?: BeforeEnterFn;
  afterEnter?: LifecycleFn;
  beforeLeave?: BeforeEnterFn;
  afterLeave?: LifecycleFn;
}
export interface CompiledRoute {
  route: Route;
  regex: RegExp;
  paramNames: string[];
  cacheKey: string;
}
export type MiddlewareResult =
  | { type: "abort" }
  | { type: "redirect"; target: string }
  | { type: "allow" };
export type RenderResult =
  | {
      status: "rendered";
      path: string;
      params: RouteParams;
      query: ParsedQuery;
      search: string;
      route: Route;
    }
  | { status: "not-found"; path: string }
  | { status: "aborted"; path: string }
  | { status: "redirect"; redirect: string }
  | { status: "error"; path?: string; error?: unknown };

interface CachedRender {
  render: (
    auth: boolean,
    params: RouteParams,
    container: HTMLElement,
    context: RouteContext
  ) => Promise<void> | void;
  lastUsed: number;
}

const CACHE_LIMIT = 24;
const MIDDLEWARE_TIMEOUT_MS = 5000;
const routeCache =
  getState("routeCache") instanceof Map
    ? (getState("routeCache") as Map<string, CachedRender>)
    : new Map<string, CachedRender>();
const routeMetaCache = new Map<string, Record<string, unknown>>();
let previousRoute: Route | null = null;
let activeRenderGeneration = 0;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileRoute(route: Route): CompiledRoute {
  const segments = route.path.split("/").filter(Boolean);
  const paramNames: string[] = [];
  const pattern = segments
    .map((segment) => {
      if (segment.startsWith("*")) {
        paramNames.push(segment.slice(1));
        return "(.*)";
      }
      if (segment.startsWith(":")) {
        paramNames.push(segment.slice(1));
        return "([^/]+)";
      }
      return escapeRegex(segment);
    })
    .join("/");
  return {
    route,
    regex: route.path === "/" ? /^\/$/ : new RegExp(`^/${pattern}$`),
    paramNames,
    cacheKey: route.path,
  };
}

function routeSpecificity(route: Route): number {
  const segments = route.path.split("/").filter(Boolean);
  return (
    segments.reduce(
      (score, segment) =>
        score + (segment.startsWith("*") ? 1 : segment.startsWith(":") ? 10 : 100),
      0
    ) + segments.length
  );
}

let compiledRoutesPromise: Promise<CompiledRoute[]> | null = null;

function getCompiledRoutes(): Promise<CompiledRoute[]> {
  if (!compiledRoutesPromise) {
    compiledRoutesPromise = getRoutes().then((routeList) =>
      routeList
        .slice()
        .sort((a, b) => routeSpecificity(b) - routeSpecificity(a))
        .map(compileRoute)
    );
  }
  return compiledRoutesPromise;
}

async function matchCompiledRoute(
  path: string
): Promise<{ route: Route; params: RouteParams } | null> {
  const compiledRoutes = await getCompiledRoutes();
  for (const compiled of compiledRoutes) {
    const match = path.match(compiled.regex);
    if (!match) {
      continue;
    }
    const params: RouteParams = {};
    compiled.paramNames.forEach((name, index) => {
      const raw = match[index + 1];
      if (raw === undefined) {
        return;
      }
      try {
        params[name] = decodeURIComponent(raw);
      } catch {
        params[name] = raw;
      }
    });
    return { route: compiled.route, params };
  }
  return null;
}

function parseQuery(search: string): ParsedQuery {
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

function trimOldestCache<T>(cache: Map<string, T>, getLastUsed: (value: T) => number): void {
  if (cache.size <= CACHE_LIMIT) {
    return;
  }
  const oldest = [...cache.entries()].sort((a, b) => getLastUsed(a[1]) - getLastUsed(b[1]))[0];
  if (oldest) {
    cache.delete(oldest[0]);
  }
}

function trimRouteCache(): void {
  trimOldestCache(routeCache, (value) => value.lastUsed);
}

function trimRouteMetaCache(): void {
  trimOldestCache(routeMetaCache, () => 0);
}

function invokeRender(
  renderFn: RenderFunction,
  auth: boolean,
  params: RouteParams,
  container: HTMLElement,
  context: RouteContext
): Promise<void> | void {
  if (Object.keys(params).length > 0) {
    return (renderFn as ParamRenderFunction)(auth, params, container, context);
  }
  if (renderFn.length >= 4) {
    return (renderFn as ParamRenderFunction)(auth, params, container, context);
  }
  if (renderFn.length <= 1) {
    return (renderFn as SimpleContainerRenderFunction)(container);
  }
  return (renderFn as ContainerRenderFunction)(auth, container, context);
}

function getRouteIdentity(route: Route, params: RouteParams, pathname: string): string {
  const parameterized = Object.entries(params)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${encodeURIComponent(value || "")}`)
    .join("&");
  return parameterized ? `${route.path}?${parameterized}` : `${route.path}|${pathname}`;
}

function getCachedRouteMeta(route: Route): Record<string, unknown> {
  const cached = routeMetaCache.get(route.path);
  if (cached) {
    return cached;
  }
  const meta = route.meta ? { ...route.meta } : {};
  routeMetaCache.set(route.path, meta);
  trimRouteMetaCache();
  return meta;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = window.setTimeout(
          () => reject(new RouterError("MIDDLEWARE_TIMEOUT", `${label} timed out after ${ms}ms`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      window.clearTimeout(timer);
    }
  }
}

async function runMiddleware(route: Route, context: RouteContext): Promise<MiddlewareResult> {
  for (const middleware of route.middleware || []) {
    let result: GuardResult;
    try {
      result = await withTimeout(
        Promise.resolve(middleware(context)),
        MIDDLEWARE_TIMEOUT_MS,
        `Middleware for '${route.path}'`
      );
    } catch (error) {
      throw error instanceof RouterError
        ? error
        : new RouterError("RENDER", "Middleware execution failed", error);
    }
    if (result === false) {
      return { type: "abort" };
    }
    if (typeof result === "string") {
      return { type: "redirect", target: result };
    }
    if (context.signal.aborted) {
      return { type: "abort" };
    }
  }
  return { type: "allow" };
}

function renderError(container: HTMLElement, message: string): void {
  container.replaceChildren(createElement("h1", { class: "error-heading" }, [message]));
}

export async function render(
  rawPath: string,
  contentContainer: HTMLElement | null
): Promise<RenderResult> {
  if (!contentContainer) {
    throw new RouterError("RENDER", "Router received no content container.");
  }

  let location;
  try {
    location = parseAppLocation(rawPath);
  } catch (error) {
    renderError(contentContainer, "400 Bad Request");
    return {
      status: "error",
      error: new RouterError("BAD_REQUEST", "Invalid route location", error),
    };
  }

  const matched = await matchCompiledRoute(location.path);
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
    route: { ...matched.route, meta: getCachedRouteMeta(matched.route) },
    signal: getCurrentNavigationSignal(),
  };

  if (previousRoute && previousRoute !== matched.route) {
    if (typeof previousRoute.beforeLeave === "function") {
      const leaveResult = await previousRoute.beforeLeave(context);
      if (leaveResult === false) {
        return { status: "aborted", path: location.path };
      }
      if (typeof leaveResult === "string") {
        return { status: "redirect", redirect: leaveResult };
      }
    }
  }

  const renderGeneration = ++activeRenderGeneration;
  const middlewareResult = await runMiddleware(matched.route, context);
  if (context.signal.aborted || renderGeneration !== activeRenderGeneration) {
    return { status: "aborted", path: location.path };
  }
  if (middlewareResult.type === "abort") {
    return { status: "aborted", path: location.path };
  }
  if (middlewareResult.type === "redirect") {
    return { status: "redirect", redirect: middlewareResult.target };
  }

  if (typeof matched.route.beforeEnter === "function") {
    const hookResult = await matched.route.beforeEnter(context);
    if (context.signal.aborted || renderGeneration !== activeRenderGeneration) {
      return { status: "aborted", path: location.path };
    }
    if (hookResult === false) {
      return { status: "aborted", path: location.path };
    }
    if (typeof hookResult === "string") {
      return { status: "redirect", redirect: hookResult };
    }
  }

  const staging = document.createElement("div");
  staging.setAttribute("data-route-staging", "true");
  const startTime = performance.now();
  const state = getState() || {};
  const auth = Boolean(state.auth?.isAuthenticated || state.auth?.accessToken || state.token);

  try {
    const cacheKey = getRouteIdentity(matched.route, matched.params, location.path);
    const cached = routeCache.get(cacheKey);
    if (cached) {
      cached.lastUsed = Date.now();
      await cached.render(auth, matched.params, staging, context);
    } else {
      const module = await matched.route.component();
      const exportName = matched.route.functionName || "default";
      const routeModule = module as Record<string, unknown>;
      const candidateRenderFn: unknown = routeModule[exportName] || routeModule.default;
      if (typeof candidateRenderFn !== "function") {
        throw new RouterError(
          "MODULE_LOAD",
          `Export '${exportName}' not found in component module.`
        );
      }
      const renderFn = candidateRenderFn as RenderFunction;
      await invokeRender(renderFn, auth, matched.params, staging, context);
      routeCache.set(cacheKey, {
        render: (freshAuth, freshParams, container, freshContext) =>
          invokeRender(renderFn, freshAuth, freshParams, container, freshContext),
        lastUsed: Date.now(),
      });
      trimRouteCache();
    }

    if (context.signal.aborted || renderGeneration !== activeRenderGeneration) {
      return { status: "aborted", path: location.path };
    }
    contentContainer.replaceChildren(...Array.from(staging.childNodes));

    if (
      previousRoute &&
      previousRoute !== matched.route &&
      typeof previousRoute.afterLeave === "function"
    ) {
      await previousRoute.afterLeave(context);
    }
    previousRoute = matched.route;

    track("route_render_time", {
      path: location.path,
      duration_ms: Math.round(performance.now() - startTime),
    });
    if (typeof matched.route.afterEnter === "function") {
      await matched.route.afterEnter(context);
    }
    return {
      status: "rendered",
      path: location.path,
      params: matched.params,
      query: context.query,
      search: location.search,
      route: matched.route,
    };
  } catch (error) {
    const routerError =
      error instanceof RouterError
        ? error
        : new RouterError("RENDER", "Route execution failed", error);
    track("route_render_error", {
      path: location.path,
      code: routerError.code,
      error: routerError.message,
    });
    console.error("[ROUTE_RENDER_ERROR]", routerError, routerError.cause);
    renderError(
      contentContainer,
      routerError.code === "MODULE_LOAD" ? "500 Internal Error" : "500 Internal Error"
    );
    return { status: "error", path: location.path, error: routerError };
  }
}

export function safeArgBuilder(match: RegExpMatchArray | null): string[] {
  return match ? match.slice(1).filter((value): value is string => value !== undefined) : [];
}

// Wait for routes to be registered
getRoutes();
