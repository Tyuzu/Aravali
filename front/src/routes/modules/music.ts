import { AppRoute } from "./routeTypes.js";

export const musicRoutes: AppRoute[] = [
  {
    path: "/music",
    component: () => import("../../pages/music/musiv.js"),
    functionName: "Music",
    meta: { title: "Music" },
  },
];
