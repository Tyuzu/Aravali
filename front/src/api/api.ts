import {
  API_URL,
  SRC_URL,
  CHAT_URL,
  BANNERDROP_URL,
  LIVE_URL,
  MERE_URL,
  STRIPE_URL,
  MUSIC_URL,
  getState,
} from "../state/state.js";
import Notify from "../components/ui/Notify.js";
import {
  isTokenNearExpiry,
  refreshToken,
  getNavigationRequestScope,
  getGeneralApiAbortSignal,
} from "./apiAuth.js";

/* =========================================================
   TYPES & INTERFACES
========================================================= */
export interface ApiFetchOptions {
  auth?: boolean;
  signal?: AbortSignal;
  credentials?: RequestCredentials;
  headers?: Record<string, string>;
  responseType?: "json" | "text" | "blob" | "arrayBuffer";
  timeoutMs?: number;
  notify?: boolean;
  cache?: RequestCache;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ApiErrorKind = "http" | "network" | "timeout" | "abort";

export class ApiError<TData = unknown> extends Error {
  constructor(
    message: string,
    public readonly status: number = 0,
    public readonly data?: TData,
    public readonly kind: ApiErrorKind = status >= 400 ? "http" : "network"
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function combineAbortSignals(
  signals: Array<AbortSignal | null | undefined>
): AbortSignal | undefined {
  const uniqueSignals = [
    ...new Set(signals.filter((signal): signal is AbortSignal => Boolean(signal))),
  ];

  if (uniqueSignals.length === 0) {
    return undefined;
  }
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any(uniqueSignals);
  }
  if (uniqueSignals.length === 1) {
    return uniqueSignals[0];
  }

  const controller = new AbortController();
  const abort = (event: Event): void => {
    controller.abort((event.currentTarget as AbortSignal).reason);
  };

  for (const signal of uniqueSignals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      break;
    }
    signal.addEventListener("abort", abort, { once: true });
  }
  return controller.signal;
}

async function parseResponse<T>(
  response: Response,
  responseType?: ApiFetchOptions["responseType"]
): Promise<T> {
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  if (responseType === "text") {
    return (await response.text()) as T;
  }

  if (responseType === "blob") {
    return (await response.blob()) as T;
  }

  if (responseType === "arrayBuffer") {
    return (await response.arrayBuffer()) as T;
  }

  const contentType = response.headers.get("content-type")?.toLowerCase() || "";
  if (contentType.includes("application/json") || contentType.includes("+json")) {
    const data = await response.json().catch(() => null);
    return (data ?? ({} as T)) as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}

/* =========================================================
   LOW-LEVEL FETCH
========================================================= */
async function apixFetch<TData = unknown>(
  endpoint: string,
  method: HttpMethod = "GET",
  body: unknown = null,
  options: ApiFetchOptions = {},
  retry = false
): Promise<TData> {
  const timeoutMs = options.timeoutMs ?? 30_000;
  const timeoutController = new AbortController();
  const timeoutId =
    timeoutMs > 0 ? window.setTimeout(() => timeoutController.abort(), timeoutMs) : undefined;

  try {
    const token = getState("token");
    const nearExpiry = token && isTokenNearExpiry(token);

    if (options.auth !== false && nearExpiry && !retry) {
      const refreshed = await refreshToken();
      if (!refreshed) {
        throw new ApiError("Unauthorized", 401, undefined, "http");
      }
    }

    const signal = combineAbortSignals([
      options.signal,
      timeoutController.signal,
      getNavigationRequestScope().signal,
      getGeneralApiAbortSignal(),
    ]);

    const fetchOptions: RequestInit & { headers: Record<string, string> } = {
      method,
      credentials: options.credentials ?? "include",
      headers: { ...(options.headers || {}) },
      signal,
      cache: options.cache,
    };

    const currentToken = getState("token");
    if (options.auth !== false && currentToken) {
      fetchOptions.headers["Authorization"] = `Bearer ${currentToken}`;
    }

    if (body !== null && body !== undefined) {
      if (body instanceof FormData) {
        fetchOptions.body = body;
      } else {
        fetchOptions.headers["Content-Type"] = "application/json";
        fetchOptions.body = JSON.stringify(body);
      }
    }

    let response: Response;
    try {
      response = await fetch(endpoint, fetchOptions);
    } catch (error: unknown) {
      if (isAbortError(error) || timeoutController.signal.aborted) {
        throw timeoutController.signal.aborted
          ? new ApiError("Request timed out", 408, undefined, "timeout")
          : error;
      }
      throw new ApiError("Network error", 0, undefined, "network");
    }

    if (response.status === 401 && !retry && options.auth !== false) {
      const refreshed = await refreshToken();
      if (refreshed) {
        return apixFetch<TData>(endpoint, method, body, options, true);
      }
      throw new ApiError("Unauthorized", 401, undefined, "http");
    }

    const data = await parseResponse<TData>(response, options.responseType);

    if (!response.ok) {
      const errorData =
        data && typeof data === "object" ? (data as Record<string, unknown>) : undefined;
      const message =
        typeof data === "string" && data.trim()
          ? data.trim()
          : typeof errorData?.error === "string"
            ? errorData.error
            : typeof errorData?.message === "string"
              ? errorData.message
              : `HTTP ${response.status}`;
      throw new ApiError<TData>(message, response.status, data, "http");
    }

    return data;
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId);
    }
  }
}

export interface ApiFetchConfig {
  baseUrl?: string;
  auth?: boolean;
  notify?: boolean;
  timeoutMs?: number;
}

export async function apiFetch<TData = unknown>(
  endpoint: string,
  method: HttpMethod = "GET",
  body: unknown = null,
  options: ApiFetchOptions = {},
  config: ApiFetchConfig = {}
): Promise<TData> {
  const baseUrl = config.baseUrl ?? API_URL;
  const mergedOptions: ApiFetchOptions = {
    ...options,
    auth: config.auth ?? options.auth,
    notify: config.notify ?? options.notify,
    timeoutMs: config.timeoutMs ?? options.timeoutMs,
  };

  try {
    const url = /^https?:\/\//i.test(endpoint) ? endpoint : `${baseUrl}${endpoint}`;

    if (method === "GET" && options.cache !== "no-store" && !options.signal?.aborted) {
      const key = getInflightRequestKey(url, method, mergedOptions);

      const completed = completedGetResponses.get(key);
      if (completed && completed.expiresAt > Date.now()) {
        return completed.value as TData;
      }
      completedGetResponses.delete(key);

      const existing = inflightGetRequests.get(key);
      if (existing) {
        return await existing as TData;
      }

      const request = apixFetch<TData>(url, method, body, mergedOptions);
      inflightGetRequests.set(key, request);
      try {
        const value = await request;
        completedGetResponses.set(key, {
          value,
          expiresAt: Date.now() + GET_RESPONSE_CACHE_MS,
        });
        return value;
      } finally {
        inflightGetRequests.delete(key);
      }
    }

    return await apixFetch<TData>(url, method, body, mergedOptions);
  } catch (error: unknown) {
    if (isAbortError(error) || (error instanceof ApiError && error.kind === "timeout")) {
      throw error;
    }
    if (error instanceof ApiError && error.status === 401 && mergedOptions.auth !== false) {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    } else if (mergedOptions.notify === true) {
      Notify(error instanceof Error ? error.message : "Network error", { type: "error" });
    }
    throw error;
  }
}

/* =========================================================
   HTTP SHORTCUTS
========================================================= */
export const api = {
  get: <T = unknown>(endpoint: string, options: ApiFetchOptions = {}) =>
    apiFetch<T>(endpoint, "GET", null, options),
  post: <T = unknown>(endpoint: string, body?: unknown, options: ApiFetchOptions = {}) =>
    apiFetch<T>(endpoint, "POST", body, options),
  put: <T = unknown>(endpoint: string, body?: unknown, options: ApiFetchOptions = {}) =>
    apiFetch<T>(endpoint, "PUT", body, options),
  patch: <T = unknown>(endpoint: string, body?: unknown, options: ApiFetchOptions = {}) =>
    apiFetch<T>(endpoint, "PATCH", body, options),
  delete: <T = unknown>(endpoint: string, options: ApiFetchOptions = {}) =>
    apiFetch<T>(endpoint, "DELETE", null, options),
};

/* =========================================================
   DOMAIN ENDPOINTS
========================================================= */
export const liveFetch = <T = unknown>(
  endpoint: string,
  method: HttpMethod,
  body?: unknown,
  options?: ApiFetchOptions
) => apiFetch<T>(endpoint, method, body, options, { baseUrl: LIVE_URL });

export const bannerFetch = <T = unknown>(
  endpoint: string,
  method: HttpMethod,
  body?: unknown,
  options?: ApiFetchOptions
) => apiFetch<T>(endpoint, method, body, options, { baseUrl: BANNERDROP_URL });

export const chatFetch = <T = unknown>(
  endpoint: string,
  method: HttpMethod,
  body?: unknown,
  options?: ApiFetchOptions
) => apiFetch<T>(endpoint, method, body, options, { baseUrl: CHAT_URL });

export const mereFetch = <T = unknown>(
  endpoint: string,
  method: HttpMethod,
  body?: unknown,
  options?: ApiFetchOptions
) => apiFetch<T>(endpoint, method, body, options, { baseUrl: MERE_URL });

export const stripeFetch = <T = unknown>(
  endpoint: string,
  method: HttpMethod,
  body?: unknown,
  options?: ApiFetchOptions
) => apiFetch<T>(endpoint, method, body, options, { baseUrl: STRIPE_URL });

export const musicFetch = <T = unknown>(
  endpoint: string,
  method: HttpMethod,
  body?: unknown,
  options?: ApiFetchOptions
) => apiFetch<T>(endpoint, method, body, options, { baseUrl: MUSIC_URL });

export { apixFetch, API_URL, SRC_URL };

const inflightGetRequests = new Map<string, Promise<unknown>>();
const completedGetResponses = new Map<string, { value: unknown; expiresAt: number }>();
const GET_RESPONSE_CACHE_MS = 1_000;
const navigationScopeIds = new WeakMap<AbortController, number>();
let nextNavigationScopeId = 1;

function getNavigationScopeId(): number {
  const scope = getNavigationRequestScope();
  let id = navigationScopeIds.get(scope);
  if (!id) {
    id = nextNavigationScopeId++;
    navigationScopeIds.set(scope, id);
  }
  return id;
}

function getInflightRequestKey(
  url: string,
  method: HttpMethod,
  options: ApiFetchOptions
): string {
  const headers = Object.entries(options.headers ?? {})
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => `${name}:${value}`)
    .join("|");
  const token = getState("token") as string | null | undefined;
  return JSON.stringify([
    method,
    url,
    headers,
    options.auth !== false,
    options.credentials ?? "include",
    options.responseType ?? "json",
    token ?? "",
  ]);
}
