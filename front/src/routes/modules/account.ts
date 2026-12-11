import { AppRoute } from "./routeTypes.js";

export const accountRoutes: AppRoute[] = [
  {
    path: "/login",
    component: () => import("../../pages/auth/auth.js"),
    functionName: "Auth",
    meta: { guestOnly: true, title: "Login" },
  },
  {
    path: "/profile",
    component: () => import("../../pages/profile/userProfile.js"),
    functionName: "MyProfile",
    meta: { requiresAuth: true, title: "My Profile" },
  },
  {
    path: "/user/:id",
    component: () => import("../../pages/profile/userProfile.js"),
    functionName: "UserProfile",
    meta: { title: "User Profile" },
  },
  {
    path: "/settings",
    component: () => import("../../pages/profile/settings.js"),
    functionName: "Settings",
    meta: { requiresAuth: true, title: "Account Settings" },
  },
];

export const storefrontRoutes: AppRoute[] = [
  {
    path: "/storefront",
    component: () => import("../../pages/storefront/storefront.js"),
    functionName: "Storefront",
    meta: { requiresAuth: true, title: "My Storefront" },
  },
  {
    path: "/storefront/u/:id",
    component: () => import("../../pages/storefront/storefront.js"),
    functionName: "Storefront",
    meta: { title: "Storefront" },
  },
];
