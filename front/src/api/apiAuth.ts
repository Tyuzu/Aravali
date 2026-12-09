import { API_URL, getState, setState } from "../state/state.js";
import { generateUUID } from "../utils/genUUID.js";

/* =========================================================
   TYPES & INTERFACES
========================================================= */
export interface JwtPayload {
  exp?: number;
  userid?: string;
  userID?: string;
  sub?: string;
  username?: string;
  roles?: string[];
  role?: string | string[];
  permissions?: string[];
  [key: string]: unknown;
}

export interface AuthPayload {
  token: string;
  user: Record<string, unknown> | null;
  userid: string | null;
  username: string;
  roles: string[];
  permissions: string[];
  auth: {
    isAuthenticated: boolean;
    accessToken: string;
    user: Record<string, unknown> | null;
    roles: string[];
    permissions: string[];
  };
}

export interface LockResult {
  lockedByOtherTab?: boolean;
}

export interface RefreshLockData {
  owner: string;
  ts: number;
}

/* =========================================================
   CONSTANTS & INITIALIZATION
========================================================= */
const REFRESH_BUFFER_MS = 2 * 60 * 1000;
const REFRESH_LOCK_TTL = 10_000;
const REFRESH_WAIT_TIMEOUT = 12_000;
const TAB_ID =
  typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : generateUUID();
const REFRESH_LOCK_KEY = "__refresh_lock__";
const AUTH_CHANNEL =
  typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("auth_channel") : null;

/* =========================================================
   NAVIGATION REQUEST CANCELLATION
========================================================= */
export let navigationAbortController = new AbortController();
let navigationRequestScope: AbortController | null = null;
let generalApiAbortController = new AbortController();

export function beginNavigationRequestScope(): AbortController {
  if (navigationRequestScope) {
    navigationRequestScope.abort();
  }
  navigationRequestScope = new AbortController();
  navigationAbortController = navigationRequestScope;
  return navigationRequestScope;
}

export function getNavigationRequestScope(): AbortController {
  if (!navigationRequestScope) {
    navigationRequestScope = beginNavigationRequestScope();
  }
  return navigationRequestScope;
}

export function endNavigationRequestScope(controller?: AbortController): void {
  if (!controller || controller === navigationRequestScope) {
    if (navigationRequestScope) {
      navigationRequestScope = null;
    }
  }
}

export function abortInflightApiRequests(): void {
  generalApiAbortController.abort();
  generalApiAbortController = new AbortController();
}

export function getGeneralApiAbortSignal(): AbortSignal {
  return generalApiAbortController.signal;
}

/* =========================================================
   JWT
========================================================= */
export function parseJwt(token: string | null | undefined): JwtPayload | null {
  try {
    const payload = token?.split(".")[1];
    if (!payload) {
      return null;
    }
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as JwtPayload;
  } catch {
    return null;
  }
}

export function isTokenNearExpiry(
  token: string | null | undefined,
  bufferMs: number = REFRESH_BUFFER_MS
): boolean {
  const payload = parseJwt(token);
  if (!payload?.exp) {
    return false;
  }
  return Date.now() > payload.exp * 1000 - bufferMs;
}

/* =========================================================
   REFRESH LOCK
========================================================= */
async function withRefreshLock<T>(taskCallback: () => Promise<T>): Promise<T | LockResult> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("auth_refresh_lock", async () => {
      return taskCallback();
    });
  }

  const now = Date.now();
  try {
    const raw = localStorage.getItem(REFRESH_LOCK_KEY);
    if (raw) {
      let lock: RefreshLockData | null = null;
      try {
        lock = JSON.parse(raw) as RefreshLockData;
      } catch {
        lock = null;
      }
      const age = lock?.ts ? now - lock.ts : REFRESH_LOCK_TTL + 1;
      if (lock?.owner && age >= 0 && age < REFRESH_LOCK_TTL && lock.owner !== TAB_ID) {
        return { lockedByOtherTab: true };
      }
      if (!lock || age >= REFRESH_LOCK_TTL || !Number.isFinite(age)) {
        localStorage.removeItem(REFRESH_LOCK_KEY);
      }
    }
    localStorage.setItem(REFRESH_LOCK_KEY, JSON.stringify({ owner: TAB_ID, ts: now }));
  } catch {
    // Continue without cross-tab lock.
  }

  try {
    return await taskCallback();
  } finally {
    try {
      const raw = localStorage.getItem(REFRESH_LOCK_KEY);
      if (raw) {
        const lock: RefreshLockData = JSON.parse(raw);
        if (lock.owner === TAB_ID) {
          localStorage.removeItem(REFRESH_LOCK_KEY);
        }
      }
    } catch {
      // Ignore lock cleanup failures.
    }
  }
}

/* =========================================================
   NORMALIZE ROLES AND PERMISSIONS
========================================================= */
export function normalizeRoles(value: unknown): string[] {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string" && value.trim()
      ? [value]
      : [];
  return [
    ...new Set(
      values
        .filter((item): item is string => typeof item === "string" && item.trim() !== "")
        .map((item) => item.trim())
    ),
  ];
}

export function normalizePermissions(value: unknown): string[] {
  return normalizeRoles(value);
}

/* =========================================================
   EXTRACT JWT CLAIMS
========================================================= */
export function extractJwtClaims(token: string): {
  userId: string;
  username: string;
  roles: string[];
  permissions: string[];
} {
  const payload = parseJwt(token);
  if (!payload) {
    return { userId: "", username: "", roles: [], permissions: [] };
  }

  const userId =
    typeof payload.userid === "string"
      ? payload.userid
      : typeof payload.userID === "string"
        ? payload.userID
        : typeof payload.sub === "string"
          ? payload.sub
          : "";

  return {
    userId,
    username: typeof payload.username === "string" ? payload.username : "",
    roles: normalizeRoles(payload.roles ?? payload.role),
    permissions: normalizePermissions(payload.permissions),
  };
}

/* =========================================================
   CANCEL SCHEDULED REFRESH
========================================================= */
export function cancelScheduledRefresh(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  refreshGeneration += 1;
}

function waitForTokenChange(
  previousToken: string | null,
  timeoutMs: number = REFRESH_WAIT_TIMEOUT
): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (changed: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeoutId);
      AUTH_CHANNEL?.removeEventListener("message", onMessage);
      resolve(changed);
    };

    const onMessage = (event: MessageEvent): void => {
      if (event.data?.type === "TOKEN_REFRESHED") {
        finish(getState("token") !== previousToken);
      }
    };

    const timeoutId = setTimeout(() => finish(false), timeoutMs);
    AUTH_CHANNEL?.addEventListener("message", onMessage);
  });
}

/* =========================================================
   TOKEN REFRESH
========================================================= */
let refreshPromise: Promise<boolean> | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let refreshGeneration = 0;

export async function refreshToken(): Promise<boolean> {
  const refreshGenerationAtStart = refreshGeneration;

  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }
  if (refreshPromise) {
    return refreshPromise;
  }

  const previousToken = getState("token");
  setState({ auth: { loading: true, status: "refreshing" } });

  refreshPromise = (async (): Promise<boolean> => {
    let success = false;

    const lockResult = await withRefreshLock(async () => {
      const currentToken = getState("token");
      if (currentToken && !isTokenNearExpiry(currentToken)) {
        success = true;
        return;
      }

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10_000);

        try {
          const response = await fetch(`${API_URL}/auth/refresh`, {
            method: "POST",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
              "X-Refresh-Intent": "1",
            },
            signal: controller.signal,
          });

          if (!response.ok) {
            success = false;
            return;
          }

          const data = (await response.json().catch(() => null)) as {
            data?: { token?: string; Token?: string };
            token?: string;
            Token?: string;
          } | null;
          const token = data?.data?.token || data?.data?.Token || data?.token || data?.Token;

          if (!token) {
            success = false;
            return;
          }

          const claims = extractJwtClaims(token);
          if (!parseJwt(token)) {
            success = false;
            return;
          }

          if (refreshGeneration !== refreshGenerationAtStart) {
            success = false;
            return;
          }

          const refreshedUser = claims.userId
            ? { userid: claims.userId, id: claims.userId, username: claims.username }
            : null;
          const authPayload: AuthPayload = {
            token,
            user: refreshedUser,
            userid: claims.userId || null,
            username: claims.username,
            roles: claims.roles,
            permissions: claims.permissions,
            auth: {
              isAuthenticated: true,
              accessToken: token,
              user: refreshedUser,
              roles: claims.roles,
              permissions: claims.permissions,
            },
          };

          setState(
            {
              token,
              user: claims.userId
                ? { userid: claims.userId, id: claims.userId, username: claims.username }
                : null,
              userid: claims.userId || null,
              username: claims.username,
              roles: claims.roles,
              permissions: claims.permissions,
              auth: {
                isAuthenticated: true,
                accessToken: token,
                user: claims.userId
                  ? { userid: claims.userId, id: claims.userId, username: claims.username }
                  : null,
                roles: claims.roles,
                permissions: claims.permissions,
                loading: false,
                status: "authenticated",
              },
            },
            { persist: true }
          );
          AUTH_CHANNEL?.postMessage({
            type: "TOKEN_REFRESHED",
            payload: authPayload,
          });
          success = true;
        } finally {
          clearTimeout(timeoutId);
        }
      } catch (error: unknown) {
        if (error instanceof Error && error.name === "AbortError") {
          console.warn("[Auth] Token refresh request timed out.");
        } else {
          console.error("[Auth] Token refresh request failed:", error);
        }
        success = false;
      }
    });

    if (lockResult && "lockedByOtherTab" in lockResult && lockResult.lockedByOtherTab) {
      success = await waitForTokenChange(previousToken);
    }

    if (refreshGeneration !== refreshGenerationAtStart) {
      success = false;
    }

    if (success) {
      setState({ auth: { loading: false, status: "authenticated", isAuthenticated: true } });
      scheduleBackgroundRefresh();
    } else {
      setState({ auth: { loading: false, status: "unauthenticated", isAuthenticated: false } });
    }

    return success;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

/* =========================================================
   BACKGROUND REFRESH
========================================================= */
export function scheduleBackgroundRefresh(): void {
  if (refreshTimer) {
    clearTimeout(refreshTimer);
    refreshTimer = null;
  }

  const token = getState("token");
  if (!token) {
    return;
  }

  const payload = parseJwt(token);
  if (!payload?.exp) {
    return;
  }

  const delay = payload.exp * 1000 - REFRESH_BUFFER_MS - Date.now();

  const handleRefresh = async (): Promise<void> => {
    const success = await refreshToken();
    if (!success && getState("token") && document.visibilityState !== "hidden") {
      window.dispatchEvent(new CustomEvent("auth:unauthorized"));
    }
  };

  if (delay <= 0) {
    void handleRefresh();
    return;
  }

  const MAX_TIMER_DELAY = 2_147_000_000;
  refreshTimer = setTimeout(handleRefresh, Math.min(delay, MAX_TIMER_DELAY));
}

/* =========================================================
   AUTH CHANNEL
========================================================= */
AUTH_CHANNEL?.addEventListener("message", (event: MessageEvent) => {
  if (!event.data || typeof event.data !== "object") {
    return;
  }
  if (event.data.type === "TOKEN_REFRESHED") {
    const payload = event.data.payload;
    if (!payload || typeof payload !== "object" || typeof payload.token !== "string") {
      return;
    }
    if (!parseJwt(payload.token)) {
      return;
    }
    setState(payload, { persist: true });
    scheduleBackgroundRefresh();
  }
  if (event.data.type === "LOGOUT") {
    cancelScheduledRefresh();
    setState(
      {
        auth: {
          isAuthenticated: false,
          accessToken: null,
          user: null,
          loading: false,
          status: "unauthenticated",
        },
      },
      { persist: true }
    );
  }
});

/* =========================================================
   LOCAL AUTH EVENTS
========================================================= */
if (typeof window !== "undefined") {
  window.addEventListener("auth:logout", (event: CustomEventInit) => {
    if (!event.detail?.broadcast) {
      return;
    }
    AUTH_CHANNEL?.postMessage({
      type: "LOGOUT",
    });
  });
}

/* =========================================================
   VISIBILITY REFRESH
========================================================= */
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      return;
    }
    const token = getState("token");
    if (token && isTokenNearExpiry(token)) {
      refreshToken().then((success) => {
        if (!success) {
          window.dispatchEvent(new CustomEvent("auth:unauthorized"));
        }
      });
    } else {
      scheduleBackgroundRefresh();
    }
  });
}

/* =========================================================
   INITIAL REFRESH TIMER
========================================================= */
scheduleBackgroundRefresh();
