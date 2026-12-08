import type { AppState, AuthState, User } from "./types";

export const AUTH_ALIAS_KEYS = new Set<string>([
  "token",
  "user",
  "roles",
  "permissions",
  "username",
  "userid",
  "isLoggedIn",
]);

export function normalizeRoles(roles: unknown): string[] {
  const values = Array.isArray(roles) ? roles : roles == null ? [] : [roles];
  return [
    ...new Set(
      values
        .filter((role) => role !== null && role !== undefined)
        .map((role) => String(role).trim())
        .filter((role) => role.length > 0)
    ),
  ];
}

export function normalizePermissions(permissions: unknown): string[] {
  const values = Array.isArray(permissions)
    ? permissions
    : permissions == null
      ? []
      : [permissions];
  return [
    ...new Set(
      values
        .filter((permission) => permission !== null && permission !== undefined)
        .map((permission) => String(permission).trim())
        .filter((permission) => permission.length > 0)
    ),
  ];
}

export function normalizeAuth(
  authValue: Partial<AuthState> = {},
  previousAuth: Partial<AuthState> = {}
): AuthState {
  const source = authValue && typeof authValue === "object" ? authValue : {};
  const previous = previousAuth && typeof previousAuth === "object" ? previousAuth : {};

  const explicitAuthState = Object.prototype.hasOwnProperty.call(source, "isAuthenticated")
    ? Boolean(source.isAuthenticated)
    : undefined;

  const accessToken =
    explicitAuthState === false
      ? null
      : Object.prototype.hasOwnProperty.call(source, "accessToken")
        ? source.accessToken || null
        : previous.accessToken || null;
  const user =
    explicitAuthState === false
      ? null
      : Object.prototype.hasOwnProperty.call(source, "user")
        ? source.user || null
        : previous.user || null;
  const roles = normalizeRoles(
    Object.prototype.hasOwnProperty.call(source, "roles") ? source.roles : previous.roles
  );
  const permissions = normalizePermissions(
    Object.prototype.hasOwnProperty.call(source, "permissions")
      ? source.permissions
      : previous.permissions
  );
  const hasUserIdentity = Boolean(user && typeof user === "object" && (user.id || user.userid));
  const isAuthenticated =
    explicitAuthState !== undefined ? explicitAuthState : Boolean(accessToken || hasUserIdentity);
  const loading = Object.prototype.hasOwnProperty.call(source, "loading")
    ? Boolean(source.loading)
    : Boolean(previous.loading);
  const status = Object.prototype.hasOwnProperty.call(source, "status")
    ? (source.status as AuthState["status"])
    : loading
      ? "refreshing"
      : isAuthenticated
        ? "authenticated"
        : "unauthenticated";

  return {
    isAuthenticated,
    loading,
    status,
    accessToken,
    user,
    roles,
    permissions,
  };
}

export function syncDerivedAuthState(
  rawState: AppState,
  nextAuth: Partial<AuthState> = rawState.auth
): void {
  const user = nextAuth?.user;
  const hasUserIdentity = Boolean(user && typeof user === "object" && (user.id || user.userid));
  rawState.isLoggedIn = Boolean(
    nextAuth?.isAuthenticated || nextAuth?.accessToken || hasUserIdentity
  );
}

export function getAuthAlias(rawState: AppState, key: "token"): string | null;
export function getAuthAlias(rawState: AppState, key: "user"): User | null;
export function getAuthAlias(rawState: AppState, key: "roles"): string[];
export function getAuthAlias(rawState: AppState, key: "permissions"): string[];
export function getAuthAlias(rawState: AppState, key: "isLoggedIn"): boolean;
export function getAuthAlias(rawState: AppState, key: "username"): string;
export function getAuthAlias(rawState: AppState, key: "userid"): string | number | null;
export function getAuthAlias(rawState: AppState, key: string): unknown;
export function getAuthAlias(rawState: AppState, key: string): unknown {
  switch (key) {
    case "token":
      return rawState.auth?.accessToken || null;
    case "user":
      return rawState.auth?.user || null;
    case "roles":
      return Array.isArray(rawState.auth?.roles) ? rawState.auth.roles : [];
    case "permissions":
      return Array.isArray(rawState.auth?.permissions) ? rawState.auth.permissions : [];
    case "isLoggedIn": {
      const user = rawState.auth?.user;
      const hasUserValidId = Boolean(user && typeof user === "object" && (user.id || user.userid));
      return Boolean(
        rawState.isLoggedIn ||
        rawState.auth?.isAuthenticated ||
        rawState.auth?.accessToken ||
        hasUserValidId
      );
    }
    case "username": {
      const user = rawState.auth?.user;
      if (user && typeof user === "object") {
        return user?.username ?? user?.name ?? "";
      }
      return typeof user === "string" ? user : "";
    }
    case "userid": {
      const user = rawState.auth?.user;
      if (user && typeof user === "object") {
        return user?.id ?? user?.userid ?? null;
      }
      return null;
    }
    default:
      return undefined;
  }
}

export function updateAuthUserProperty(rawState: AppState, property: string, value: unknown): void {
  const currentUser = rawState.auth?.user;
  if (currentUser && typeof currentUser === "object" && !Array.isArray(currentUser)) {
    rawState.auth.user = {
      ...currentUser,
      [property]: value,
    };
  } else {
    rawState.auth.user = {
      [property]: value,
    };
  }
}
