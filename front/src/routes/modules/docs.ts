import { AppRoute } from "./routeTypes.js";

export const docsRoutes: AppRoute[] = [
  {
    path: "/aboutWebSite",
    component: () => import("../../pages/docs/aboutWebSite.js"),
    functionName: "AboutWebsite",
    meta: { title: "About WebSite" },
  },
];
