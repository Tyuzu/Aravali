import { getState } from "../state/state.js";
import { refreshToken } from "../api/apiAuth.js";
import { webSiteName } from "../config/envConfig.js";

/* =========================================================
   TYPES & INTERFACES
========================================================= */
declare global {
  interface Window {
    gtag?: (event: string, action: string, params: Record<string, any>) => void;
  }
}

export type MatchMode = "ANY" | "ALL";

export interface RouteMeta {
  title?: string;
  description?: string;
  requiresAuth?: boolean;
  guestOnly?: boolean;
  requiresOnboarding?: boolean;
  roles?: string[];
  roleMatchMode?: MatchMode;
  permissions?: string[];
  permMatchMode?: MatchMode;
  featureFlag?: string;
  [key: string]: any;
}

export interface RouteContext {
  path: string;
  search?: string;
  query?: Record<string, string>;
  fullPath?: string;
  params?: Record<string, string | undefined>;
  route?: {
    meta?: RouteMeta;
    [key: string]: any;
  };
}

export type GuardResult = boolean | string;
export type GuardFunction = (context: RouteContext) => Promise<GuardResult> | GuardResult;

export interface AuthState {
  state: Record<string, unknown>;
  auth: {
    accessToken?: string | null;
    user?: unknown;
    roles?: unknown;
    permissions?: unknown;
    isAuthenticated?: boolean;
    loading?: boolean;
    status?: string;
  };
  user: Record<string, unknown>;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  roles: string[];
  permissions: string[];
  isProfileComplete: boolean;
}

/* =========================================================
   AUTH STATE
========================================================= */
function normalizeArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string" && Boolean(item));
  }
  if (typeof value === "string" && value.trim()) {
    return [value];
  }
  return [];
}

function getAuthState(): AuthState {
  const state = (getState() || {}) as Record<string, unknown>;
  const auth =
    state.auth && typeof state.auth === "object"
      ? (state.auth as AuthState["auth"])
      : {};
  const userSource =
    state.user ?? auth.user ?? state.userProfile ?? {};
  const user =
    userSource && typeof userSource === "object"
      ? (userSource as Record<string, unknown>)
      : {};
  const accessToken =
    typeof auth.accessToken === "string"
      ? auth.accessToken
      : typeof state.token === "string"
        ? state.token
        : null;
  const roles = normalizeArray(
    auth.roles ?? user.roles ?? user.role ??
      (state.userProfile && typeof state.userProfile === "object"
        ? (state.userProfile as Record<string, unknown>).roles
        : undefined)
  );
  const permissions = normalizeArray(auth.permissions ?? user.permissions);
  const isAuthenticated = Boolean(auth.isAuthenticated || accessToken);
  const userProfile =
    state.userProfile && typeof state.userProfile === "object"
      ? (state.userProfile as Record<string, unknown>)
      : {};

  return {
    state,
    auth,
    user,
    accessToken,
    isAuthenticated,
    isLoading: auth.loading === true,
    roles,
    permissions,
    isProfileComplete:
      typeof user.isProfileComplete === "boolean"
        ? user.isProfileComplete
        : typeof userProfile.isProfileComplete === "boolean"
          ? userProfile.isProfileComplete
          : true,
  };
}

/* =========================================================
   REDIRECT TARGET
========================================================= */
function getFullTarget(context: RouteContext): string {
  if (context?.fullPath) {
    return context.fullPath;
  }
  const path = context?.path || "/";
  const search = context?.search || "";
  return `${path}${search}`;
}

function normalizeLoginRedirectTarget(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.includes("\\") || trimmed.startsWith("//")) {
    return null;
  }

  let candidate = trimmed.startsWith("#/") ? trimmed.slice(1) : trimmed;
  candidate = candidate.split("#")[0];

  if (!candidate.startsWith("/") || candidate.startsWith("//")) {
    return null;
  }

  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(candidate, window.location.origin);
      if (parsed.origin !== window.location.origin) {
        return null;
      }
      candidate = `${parsed.pathname}${parsed.search}`;
    } catch {
      return null;
    }
  }

  if (candidate.length > 1 && candidate.endsWith("/")) {
    candidate = candidate.slice(0, -1);
  }

  const ignoredPaths = ["/", "/login", "/logout", "/404", "/error/403", "/error/404"];
  if (ignoredPaths.includes(candidate)) {
    return null;
  }

  return candidate;
}

function storeLoginRedirect(context: RouteContext): void {
  if (typeof window === "undefined") {
    return;
  }

  const target = normalizeLoginRedirectTarget(getFullTarget(context));
  if (target) {
    sessionStorage.setItem("redirectAfterLogin", target);
  }
}

/* =========================================================
   GUARDS
========================================================= */
export async function authGuard(context: RouteContext): Promise<GuardResult> {
  await waitForAuthHydration();
  const { isAuthenticated } = getAuthState();
  if (!isAuthenticated) {
    storeLoginRedirect(context);
    return "/login";
  }
  return true;
}

export async function guestGuard(): Promise<GuardResult> {
  await waitForAuthHydration();
  const { isAuthenticated } = getAuthState();
  if (isAuthenticated) {
    return "/";
  }
  return true;
}

export function roleGuard(
  allowedRoles: string[] = [],
  matchMode: MatchMode = "ANY"
): GuardFunction {
  return async (context: RouteContext): Promise<GuardResult> => {
    await waitForAuthHydration();
    const { isAuthenticated, roles } = getAuthState();
    if (!isAuthenticated) {
      storeLoginRedirect(context);
      return "/login";
    }
    const normalizedRoles = normalizeArray(allowedRoles);
    if (normalizedRoles.length === 0) {
      return true;
    }
    const hasAccess =
      matchMode === "ALL"
        ? normalizedRoles.every((role) => roles.includes(role))
        : normalizedRoles.some((role) => roles.includes(role));

    if (!hasAccess) {
      return "/error/403";
    }
    return true;
  };
}

export function permissionGuard(
  requiredPermissions: string[] = [],
  matchMode: MatchMode = "ALL"
): GuardFunction {
  return async (context: RouteContext): Promise<GuardResult> => {
    await waitForAuthHydration();
    const { isAuthenticated, permissions } = getAuthState();
    if (!isAuthenticated) {
      storeLoginRedirect(context);
      return "/login";
    }
    const required = normalizeArray(requiredPermissions);
    if (required.length === 0) {
      return true;
    }
    const hasAccess =
      matchMode === "ALL"
        ? required.every((permission) => permissions.includes(permission))
        : required.some((permission) => permissions.includes(permission));

    if (!hasAccess) {
      return "/error/403";
    }
    return true;
  };
}

export async function onboardingGuard(context: RouteContext): Promise<GuardResult> {
  await waitForAuthHydration();
  const { isAuthenticated, isProfileComplete } = getAuthState();

  if (isAuthenticated) {
    // Needs onboarding but trying to go elsewhere
    if (!isProfileComplete && context.path !== "/onboarding") {
      return "/onboarding";
    }
    // Completed onboarding but trying to visit /onboarding
    if (isProfileComplete && context.path === "/onboarding") {
      return "/";
    }
  }
  return true;
}

export function featureFlagGuard(requiredFeature: string): () => Promise<GuardResult> {
  return async (): Promise<GuardResult> => {
    const state = (getState() || {}) as Record<string, unknown>;
    const config =
      state.config && typeof state.config === "object"
        ? (state.config as Record<string, unknown>)
        : {};
    const rawFlags = config.featureFlags;
    const enabledFeatures = Array.isArray(rawFlags)
      ? rawFlags.filter((feature): feature is string => typeof feature === "string")
      : [];
    if (!enabledFeatures.includes(requiredFeature)) {
      return "/404";
    }
    return true;
  };
}

export async function unsavedChangesGuard(): Promise<boolean> {
  if (typeof window === "undefined") {
    return true;
  }

  const state = (getState() || {}) as Record<string, unknown>;
  const ui =
    state.ui && typeof state.ui === "object"
      ? (state.ui as Record<string, unknown>)
      : {};
  if (ui.hasUnsavedChanges === true) {
    const confirmed = window.confirm("You have unsaved changes. Are you sure you want to leave?");
    if (!confirmed) {
      return false;
    }
  }
  return true;
}

async function waitForAuthHydration(): Promise<void> {
  const state = (getState() || {}) as Record<string, unknown>;
  const auth =
    state.auth && typeof state.auth === "object"
      ? (state.auth as Record<string, unknown>)
      : {};

  if (auth.loading !== true && auth.status !== "refreshing") {
    return;
  }

  try {
    await refreshToken();
  } catch {
    // refreshToken normally converts network failures into an unauthenticated state.
  }
}

/* =========================================================
   SIDE EFFECTS
========================================================= */
export function titleGuard(context: RouteContext): void {
  if (typeof document === "undefined") {
    return;
  }

  const meta = context.route?.meta || {};
  const { title, description } = meta;
  document.title = title ? `${title}` : webSiteName;
  if (description) {
    let metaDescription = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (!metaDescription) {
      metaDescription = document.createElement("meta");
      metaDescription.name = "description";
      document.head.appendChild(metaDescription);
    }
    metaDescription.content = description;
  }
}

export function analyticsGuard(context: RouteContext): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") {
    return;
  }
  window.gtag("event", "page_view", {
    page_path: context.fullPath || context.path,
    page_title: context.route?.meta?.title || document.title,
  });
}

/* =========================================================
   META PIPELINE
========================================================= */
export async function metaGuard(context: RouteContext): Promise<GuardResult> {
  const meta = context.route?.meta || {};

  // 1. Unsaved Changes
  const unsavedResult = await unsavedChangesGuard();
  if (unsavedResult === false) {
    return false;
  }

  // 2. Auth & Guest
  if (meta.requiresAuth) {
    const result = await authGuard(context);
    if (typeof result === "string" || result === false) {
      return result;
    }
  }
  if (meta.guestOnly) {
    const result = await guestGuard();
    if (typeof result === "string" || result === false) {
      return result;
    }
  }

  // 3. Onboarding
  if (meta.requiresOnboarding !== undefined) {
    const result = await onboardingGuard(context);
    if (typeof result === "string" || result === false) {
      return result;
    }
  }

  // 4. Roles
  if (Array.isArray(meta.roles) && meta.roles.length > 0) {
    const result = await roleGuard(meta.roles, meta.roleMatchMode || "ANY")(context);
    if (typeof result === "string" || result === false) {
      return result;
    }
  }

  // 5. Permissions
  if (Array.isArray(meta.permissions) && meta.permissions.length > 0) {
    const result = await permissionGuard(meta.permissions, meta.permMatchMode || "ALL")(context);
    if (typeof result === "string" || result === false) {
      return result;
    }
  }

  // 6. Feature Flags
  if (meta.featureFlag) {
    const result = await featureFlagGuard(meta.featureFlag)();
    if (typeof result === "string" || result === false) {
      return result;
    }
  }

  // 7. Side Effects
  titleGuard(context);
  analyticsGuard(context);
  return true;
}
