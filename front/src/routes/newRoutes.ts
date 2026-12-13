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

/* =======================================================
   FEATURE ROUTES
========================================================= */

const featureModuleLoaders: Record<string, () => Promise<Record<string, unknown>>> = {
  admin: () => import("./modules/admin.js"),
  storefront: () =>
    import("./modules/account.js").then((module) => ({
      storefrontRoutes: (module as unknown as { storefrontRoutes: Route[] }).storefrontRoutes,
    })),
  farms: () => import("./modules/farms.js"),
  events: () => import("./modules/events.js"),
  baito: () => import("./modules/baito.js"),
  social: () => import("./modules/social.js"),
  chats: () => import("./modules/chats.js"),
  places: () => import("./modules/places.js"),
  delivery: () => import("./modules/delivery.js"),
  pay: () => import("./modules/commerce.js"),
  music: () => import("./modules/music.js"),
  maps: () => import("./modules/maps.js"),
};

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

async function loadCoreRoutes(): Promise<Route[]> {
  const [account, legal, docs, errors] = await Promise.all([
    import("./modules/account.js"),
    import("./modules/legal.js"),
    import("./modules/docs.js"),
    import("./modules/errors.js"),
  ]);

  return [
    ...(account.accountRoutes as Route[]),
    ...(legal.legalRoutes as Route[]),
    ...(docs.docsRoutes as Route[]),
    ...(errors.errorRoutes as Route[]),
  ];
}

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

const featureRouteExports: Record<string, string> = {
  admin: "adminRoutes",
  storefront: "storefrontRoutes",
  farms: "farmsRoutes",
  events: "eventsRoutes",
  baito: "baitoRoutes",
  social: "socialRoutes",
  chats: "chatsRoutes",
  places: "placesRoutes",
  delivery: "deliveryRoutes",
  pay: "commerceRoutes",
  music: "musicRoutes",
  maps: "mapsRoutes",
};

async function buildRoutes(): Promise<Route[]> {
  const allowedFeatures: string[] = getCurrentAllowedFeatures();
  const aggregatedRoutes: Route[] = [...coreRoutes, ...(await loadCoreRoutes())];

  await Promise.all(
    Object.entries(featureRouteExports).map(async ([featureKey, exportName]) => {
      const enabled = allowedFeatures.includes("ALL") || allowedFeatures.includes(featureKey);
      if (!enabled) {
        return;
      }

      const loader = featureModuleLoaders[featureKey];
      if (!loader) {
        return;
      }

      const module = await loader();
      const routesList = module[exportName];
      if (Array.isArray(routesList)) {
        aggregatedRoutes.push(...(routesList as Route[]));
      }
    })
  );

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

  const withMiddleware: Route[] = aggregatedRoutes.map((route) => ({
    ...route,
    middleware: [metaGuard, ...(route.middleware || [])],
  }));

  return withMiddleware.sort((a, b) => routeSpecificity(b) - routeSpecificity(a));
}

let routesPromise: Promise<Route[]> | null = null;

export function getRoutes(): Promise<Route[]> {
  if (!routesPromise) {
    routesPromise = buildRoutes();
  }
  return routesPromise;
}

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
