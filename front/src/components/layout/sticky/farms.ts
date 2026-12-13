import { searchSVG, plusCircleSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const farmsActions: StickyActionFactory = ({ isLoggedIn }) =>
  isLoggedIn
    ? [
        {
          classSuffix: "farms",
          svgMarkup: searchSVG,
          onClick: () => navigate("/farms"),
          label: "Browse farms",
        },
        {
          classSuffix: "add-farm",
          svgMarkup: plusCircleSVG,
          onClick: () => navigate("/dash/farms"),
          label: "Manage farms",
        },
      ]
    : [];
