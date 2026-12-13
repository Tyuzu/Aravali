import { placesSVG, locaSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const placesActions: StickyActionFactory = ({ isLoggedIn }) => [
  {
    classSuffix: "places",
    svgMarkup: placesSVG,
    onClick: () => navigate("/places"),
    label: "Explore places",
  },
  { classSuffix: "maps", svgMarkup: locaSVG, onClick: () => navigate("/maps"), label: "Open map" },
  ...(isLoggedIn
    ? [
        {
          classSuffix: "add-place",
          svgMarkup: locaSVG,
          onClick: () => navigate("/create-place"),
          label: "Add place",
        },
      ]
    : []),
];
