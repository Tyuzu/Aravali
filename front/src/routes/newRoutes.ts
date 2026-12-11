import { getCurrentAllowedFeatures } from "../config/domainFeatures.js";

import {
  metaGuard,
  authGuard,
  guestGuard,
  roleGuard,
  permissionGuard,
  onboardingGuard,
  featureFlagGuard,
  unsavedChangesGuard,
  titleGuard,
  analyticsGuard,
} from "../middleware/middleware.js";

/* =========================================================
   FEATURE ROUTES
========================================================= */

import { adminRoutes } from "./modules/admin.js";
import { farmsRoutes } from "./modules/farms.js";
import { eventsRoutes } from "./modules/events.js";
import { baitoRoutes } from "./modules/baito.js";
import { socialRoutes } from "./modules/social.js";
import { chatsRoutes } from "./modules/chats.js";
import { placesRoutes } from "./modules/places.js";
import { accountRoutes, storefrontRoutes } from "./modules/account.js";
import { commerceRoutes } from "./modules/commerce.js";
import { deliveryRoutes } from "./modules/delivery.js";
import { legalRoutes } from "./modules/legal.js";
import { docsRoutes } from "./modules/docs.js";
import { errorRoutes } from "./modules/errors.js";
import { musicRoutes } from "./modules/music.js";
import { mapsRoutes } from "./modules/maps.js";

/* =========================================================
   TYPES & INTERFACES
========================================================= */

export type GuardResult = true | false | string;
export type MiddlewareFn = (context: RouteContext) => Promise<GuardResult> | GuardResult;
export type BeforeEnterFn = (context: RouteContext) => Promise<GuardResult> | GuardResult;
export type LifecycleFn = (context: RouteContext) => Promise<void> | void;

export interface RouteContext {
  path: string;
  search: string;
  query: Record<string, string>;
  fullPath: string;
  params: Record<string, string | undefined>;
  route: Route;
  signal: AbortSignal;
}

export interface RouteMeta {
  title?: string;
  requiresAuth?: boolean;
  guestOnly?: boolean;
  roles?: string[];
  roleMatchMode?: "ANY" | "ALL";
  permissions?: string[];
  featureFlag?: string;
  [key: string]: unknown;
  description?: string;
  keywords?: string;
}

export interface Route {
  path: string;
  component: () => Promise<unknown>;
  functionName?: string;
  meta?: RouteMeta;
  middleware?: MiddlewareFn[];
  beforeEnter?: BeforeEnterFn;
  afterEnter?: LifecycleFn;
  beforeLeave?: BeforeEnterFn;
  afterLeave?: LifecycleFn;
}

/* =========================================================
   CORE ROUTES
========================================================= */

const coreRoutes: Route[] = [
  {
    path: "/",
    component: () => import("../pages/domainHome.js"),
    functionName: "DomainHome",
    meta: { title: "Home" },
  },
  {
    path: "/home",
    component: () => import("../pages/domainHome.js"),
    functionName: "DomainHome",
    meta: { title: "Home" },
  },
];

/* =========================================================
   LEGACY CORE MODULE ROUTES
========================================================= */

const coreModuleRoutes: Route[] = [
  ...accountRoutes,
  ...legalRoutes,
  ...docsRoutes,
  ...errorRoutes,
];

/* =========================================================
   FEATURE MODULES
========================================================= */

const featureModules: Record<string, Route[]> = {
  admin: adminRoutes,
  storefront: storefrontRoutes,
  farms: farmsRoutes,
  events: eventsRoutes,
  baito: baitoRoutes,
  social: socialRoutes,
  chats: chatsRoutes,
  places: placesRoutes,
  delivery: deliveryRoutes,
  pay: commerceRoutes,
  music: musicRoutes,
  maps: mapsRoutes,
};

/* =========================================================
   ROUTE SPECIFICITY
========================================================= */

function routeSpecificity(route: Route): number {
  const path = String(route.path || "");
  const segments = path.split("/").filter(Boolean);

  let score = 0;

  for (const segment of segments) {
    if (segment.startsWith("*")) {
      score += 1;
    } else if (segment.startsWith(":")) {
      score += 10;
    } else {
      score += 100;
    }
  }

  score += segments.length;
  return score;
}

/* =========================================================
   BUILD ROUTES
========================================================= */

function buildRoutes(): Route[] {
  const allowedFeatures: string[] = getCurrentAllowedFeatures();

  const aggregatedRoutes: Route[] = [...coreRoutes, ...coreModuleRoutes];

  Object.entries(featureModules).forEach(([featureKey, routesList]) => {
    const enabled = allowedFeatures.includes("ALL") || allowedFeatures.includes(featureKey);

    if (enabled && Array.isArray(routesList)) {
      aggregatedRoutes.push(...routesList);
    }
  });

  if (allowedFeatures.includes("ALL") || allowedFeatures.includes("admin")) {
    aggregatedRoutes.push({
      path: "/admin/*path",
      component: () => import("../pages/admin/dashboard.js"),
      functionName: "AdminDashboard",
      meta: {
        requiresAuth: true,
        roles: ["admin"],
        title: "Admin Portal",
      },
    });
  }

  /*
   * Attach middleware stack.
   * Uses metaGuard as the root orchestrator for declaring declarative route rules,
   * while allowing custom route-level guards to be appended if present.
   */
  const withMiddleware: Route[] = aggregatedRoutes.map((route) => ({
    ...route,
    middleware: [metaGuard, ...(route.middleware || [])],
  }));

  /*
   * Sort by route specificity (more specific patterns match first).
   */
  return withMiddleware.sort((a, b) => routeSpecificity(b) - routeSpecificity(a));
}

export const routes: Route[] = buildRoutes();

// Export granular middleware helpers for standalone usage if needed
export {
  metaGuard,
  authGuard,
  guestGuard,
  roleGuard,
  permissionGuard,
  onboardingGuard,
  featureFlagGuard,
  unsavedChangesGuard,
  titleGuard,
  analyticsGuard,
};
