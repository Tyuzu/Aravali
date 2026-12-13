import { shopBagSVG, plusCircleSVG, locaSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const deliveryActions: StickyActionFactory = ({ isLoggedIn }) => [
  {
    classSuffix: "deliveries",
    svgMarkup: shopBagSVG,
    onClick: () => navigate("/deliveries"),
    label: "Deliveries",
  },
  ...(isLoggedIn
    ? [
        {
          classSuffix: "create-delivery",
          svgMarkup: plusCircleSVG,
          onClick: () => navigate("/delivery/create"),
          label: "Create delivery",
        },
        {
          classSuffix: "track-delivery",
          svgMarkup: locaSVG,
          onClick: () => navigate("/deliveries"),
          label: "Track delivery",
        },
      ]
    : []),
];
