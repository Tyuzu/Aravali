import { AppRoute } from "./routeTypes.js";

export const mapsRoutes: AppRoute[] = [
  {
    path: "/map",
    component: () => import("../../pages/gtamap/mapgta.js"),
    functionName: "MapGTA",
    meta: { title: "GTA Map" },
  },
];
