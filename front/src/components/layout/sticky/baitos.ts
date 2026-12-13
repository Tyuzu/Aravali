import { searchSVG, plusCircleSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const baitosActions: StickyActionFactory = ({ isLoggedIn }) =>
  isLoggedIn
    ? [
        {
          classSuffix: "baitos",
          svgMarkup: searchSVG,
          onClick: () => navigate("/baitos"),
          label: "Find work",
        },
        {
          classSuffix: "baito-dashboard",
          svgMarkup: plusCircleSVG,
          onClick: () => navigate("/baitos/dash"),
          label: "Baito dashboard",
        },
      ]
    : [];
