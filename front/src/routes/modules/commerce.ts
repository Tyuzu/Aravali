import { AppRoute } from "./routeTypes.js";

export const commerceRoutes: AppRoute[] = [
  {
    path: "/cart",
    component: () => import("../../pages/cart/cart.js"),
    functionName: "Cart",
    meta: { requiresAuth: true, title: "Shopping Cart" },
  },
  {
    path: "/my-orders",
    component: () => import("../../pages/cart/myorders.js"),
    functionName: "MyOrders",
    meta: { requiresAuth: true, title: "My Orders" },
  },
  {
    path: "/wallet",
    component: () => import("../../pages/wallet/wallet.js"),
    functionName: "Wallet",
    meta: { requiresAuth: true, title: "Wallet" },
  },
];
