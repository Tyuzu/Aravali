import { headphonesSVG, liveStreamSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const musicActions: StickyActionFactory = () => [
  {
    classSuffix: "music",
    svgMarkup: headphonesSVG,
    onClick: () => navigate("/music"),
    label: "Browse music",
  },
  {
    classSuffix: "live-music",
    svgMarkup: liveStreamSVG,
    onClick: () => navigate("/music"),
    label: "Music library",
  },
];
