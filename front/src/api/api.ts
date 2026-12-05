import {
  API_URL,
  SRC_URL,
  CHAT_URL,
  BANNERDROP_URL,
  LIVE_URL,
  MERE_URL,
  STRIPE_URL,
  MUSIC_URL,
  getState
} from "../state/state.js";
import Notify from "../components/ui/Notify.js";
import {
  isTokenNearExpiry,
  refreshToken,
  navigationAbortController,
  getNavigationRequestScope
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
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly data?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function combineAbortSignals(signals: Array<AbortSignal | null | undefined>): AbortSignal | undefined {
  const uniqueSignals = [...new Set(signals.filter((signal): signal is AbortSignal => Boolean(signal)))];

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
    const signal = event.currentTarget as AbortSignal;
    controller.abort(signal.reason);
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

async function parseResponse<T>(response: Response, responseType?: ApiFetchOptions["responseType"]): Promise<T> {
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  if (responseType === "text") {
    return await response.text() as T;
  }

  if (responseType === "blob") {
    return await response.blob() as T;
  }

  if (responseType === "arrayBuffer") {
    return await response.arrayBuffer() as T;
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
async function apixFetch<T = unknown>(
  endpoint: string,
  method: HttpMethod = "GET",
  body: unknown = null,
  options: ApiFetchOptions = {},
  retry = false
): Promise<T> {
  try {
    const token = getState("token");
    const nearExpiry = token && isTokenNearExpiry(token);

    if (options.auth !== false && nearExpiry && !retry) {
      const refreshed = await refreshToken();
      if (!refreshed) {
        throw new ApiError("Unauthorized", 401);
      }
    }

    const routeSignal = getNavigationRequestScope().signal;
    const signal = combineAbortSignals([
      options.signal,
      routeSignal,
      navigationAbortController.signal
    ]);

    const fetchOptions: RequestInit & { headers: Record<string, string> } = {
      method,
      credentials: options.credentials ?? "include",
      headers: {
        ...(options.headers || {})
      },
      signal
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

    const response = await fetch(endpoint, fetchOptions);

    if (response.status === 401 && !retry && options.auth !== false) {
      const refreshed = await refreshToken();
      if (refreshed) {
        return apixFetch<T>(endpoint, method, body, options, true);
      }
      throw new ApiError("Unauthorized", 401);
    }

    const data = await parseResponse<unknown>(response, options.responseType);

    if (!response.ok) {
      const errorData = data && typeof data === "object"
        ? data as Record<string, unknown>
        : undefined;
      const message = typeof errorData?.error === "string"
        ? errorData.error
        : typeof errorData?.message === "string"
          ? errorData.message
          : `HTTP ${response.status}`;
      throw new ApiError(message, response.status, data);
    }

    return data as T;
  } catch (error: unknown) {
    if (isAbortError(error)) {
      // Route changes and component teardown intentionally abort in-flight requests.
      throw error;
    }
    throw error;
  }
}

/* =========================================================
   MAIN API WRAPPER
========================================================= */
export async function apiFetch<T = unknown>(
  endpoint: string,
  method: HttpMethod = "GET",
  body: unknown = null,
  options: ApiFetchOptions = {}
): Promise<T> {
  try {
    return await apixFetch<T>(`${API_URL}${endpoint}`, method, body, options);
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    if (error instanceof ApiError && error.status === 401) {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    } else {
      const message = error instanceof Error ? error.message : "Network error";
      Notify(message, {
        type: "error"
      });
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
    apiFetch<T>(endpoint, "DELETE", null, options)
};

/* =========================================================
   DOMAIN ENDPOINTS
========================================================= */
export const liveFetch = <T = unknown>(endpoint: string, method: HttpMethod, body?: unknown, options?: ApiFetchOptions) =>
  apixFetch<T>(`${LIVE_URL}${endpoint}`, method, body, options);

export const bannerFetch = <T = unknown>(endpoint: string, method: HttpMethod, body?: unknown, options?: ApiFetchOptions) =>
  apixFetch<T>(`${BANNERDROP_URL}${endpoint}`, method, body, options);

export const chatFetch = <T = unknown>(endpoint: string, method: HttpMethod, body?: unknown, options?: ApiFetchOptions) =>
  apixFetch<T>(`${CHAT_URL}${endpoint}`, method, body, options);

export const mereFetch = <T = unknown>(endpoint: string, method: HttpMethod, body?: unknown, options?: ApiFetchOptions) =>
  apixFetch<T>(`${MERE_URL}${endpoint}`, method, body, options);

export const stripeFetch = <T = unknown>(endpoint: string, method: HttpMethod, body?: unknown, options?: ApiFetchOptions) =>
  apixFetch<T>(`${STRIPE_URL}${endpoint}`, method, body, {
    ...options,
    auth: false
  });

export const musicFetch = <T = unknown>(endpoint: string, method: HttpMethod, body?: unknown, options?: ApiFetchOptions) =>
  apixFetch<T>(`${MUSIC_URL}${endpoint}`, method, body, options);

export { apixFetch, API_URL, SRC_URL };