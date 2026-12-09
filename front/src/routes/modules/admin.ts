import { RouteMeta } from "./routeTypes.js";

export interface AdminRoute {
  path: string;
  component: () => Promise<unknown>;
  functionName: string;
  meta: RouteMeta;
}

export const adminRoutes: AdminRoute[] = [
  /* =======================================================
     ADMIN
  ======================================================= */

  {
    path: "/admin",
    component: () => import("../../pages/admin/admin.js"),
    functionName: "Admin",
    meta: {
      requiresAuth: true,
      roles: ["admin"],
      title: "Admin",
    },
  },

  {
    path: "/admin/role-requests",
    component: () => import("../../pages/admin/roleRequests.js"),
    functionName: "RoleRequestsPage",
    meta: {
      requiresAuth: true,
      roles: ["admin"],
      title: "Role Requests",
    },
  },

  {
    path: "/admin/moderator-applications",
    component: () => import("../../pages/admin/moderatorApplications.js"),
    functionName: "ModeratorApplicationsPage",
    meta: {
      requiresAuth: true,
      roles: ["admin"],
      title: "Moderator Applications",
    },
  },

  {
    path: "/admin/coupons",
    component: () => import("../../pages/admin/coupons.js"),
    functionName: "CouponsPage",
    meta: {
      requiresAuth: true,
      roles: ["admin"],
      title: "Coupons",
    },
  },

  {
    path: "/admin/reports",
    component: () => import("../../pages/admin/reportReview.js"),
    functionName: "ReportReviewPage",
    meta: {
      requiresAuth: true,
      roles: ["admin", "moderator"],
      title: "Content Reports",
    },
  },

  {
    path: "/admin/appeals",
    component: () => import("../../pages/admin/appealReview.js"),
    functionName: "AppealReviewPage",
    meta: {
      requiresAuth: true,
      roles: ["admin", "moderator"],
      title: "Content Appeals",
    },
  },

  /* =======================================================
     DASHBOARD
  ======================================================= */

  {
    path: "/dash/farms",
    component: () => import("../../pages/dash/dash.js"),
    functionName: "Dash",
    meta: {
      requiresAuth: true,
      title: "Dashboard",
    },
  },
];
