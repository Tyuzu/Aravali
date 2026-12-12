import { AppRoute } from "./routeTypes.js";

export const mapsRoutes: AppRoute[] = [
  {
    path: "/maps",
    component: () => import("../../pages/gtamap/mapgta.js"),
    functionName: "MapGTA",
    meta: { title: "GTA Map" },
  },
];
