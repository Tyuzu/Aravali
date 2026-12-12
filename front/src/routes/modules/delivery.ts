import { AppRoute } from "./routeTypes.js";

export const deliveryRoutes: AppRoute[] = [
  {
    path: "/deliveries",
    component: () => import("../../pages/delivery/deliveries.js"),
    functionName: "Deliveries",
    meta: { requiresAuth: true, title: "Deliveries" },
  },
  {
    path: "/delivery/create",
    component: () => import("../../pages/delivery/createDelivery.js"),
    functionName: "Createdelivery",
    meta: { requiresAuth: true, title: "Create Delivery" },
  },
  {
    path: "/delivery/track/:id",
    component: () => import("../../pages/delivery/trackDelivery.js"),
    functionName: "TrackDelivery",
    meta: { requiresAuth: true, title: "Track Delivery" },
  },
  {
    path: "/delivery/:id",
    component: () => import("../../pages/delivery/displayDelivery.js"),
    functionName: "Delivery",
    meta: { requiresAuth: true, title: "Delivery" },
  },
  {
    path: "/dash/driver",
    component: () => import("../../pages/delivery/driverDash.js"),
    functionName: "DriverDash",
    meta: {
      requiresAuth: true,
      roles: ["driver", "admin"],
      roleMatchMode: "ANY",
      title: "Driver Dashboard",
    },
  },
  {
    path: "/delivery/addDriver",
    component: () => import("../../pages/delivery/driverDash.js"),
    functionName: "DriverDash",
    meta: {
      requiresAuth: true,
      roles: ["driver", "admin"],
      roleMatchMode: "ANY",
      title: "Register as Driver",
    },
  },
  {
    path: "/deliveries/available",
    component: () => import("../../pages/delivery/deliveries.js"),
    functionName: "Deliveries",
    meta: { requiresAuth: true, title: "Available Deliveries" },
  },
  {
    path: "/driver/earnings",
    component: () => import("../../pages/delivery/driverDash.js"),
    functionName: "DriverDash",
    meta: {
      requiresAuth: true,
      roles: ["driver", "admin"],
      roleMatchMode: "ANY",
      title: "Driver Earnings",
    },
  },
];
