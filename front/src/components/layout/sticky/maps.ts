import { locaSVG, placesSVG, plusCircleSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const mapsActions: StickyActionFactory = ({ isLoggedIn }) => [
  { classSuffix: "maps", svgMarkup: locaSVG, onClick: () => navigate("/maps"), label: "Open map" },
  {
    classSuffix: "places",
    svgMarkup: placesSVG,
    onClick: () => navigate("/places"),
    label: "Places",
  },
  ...(isLoggedIn
    ? [
        {
          classSuffix: "add-place",
          svgMarkup: plusCircleSVG,
          onClick: () => navigate("/create-place"),
          label: "Add place",
        },
      ]
    : []),
];
