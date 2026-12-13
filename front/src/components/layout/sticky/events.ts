import { calendarSVG, plusCircleSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const eventsActions: StickyActionFactory = ({ isLoggedIn }) => [
  {
    classSuffix: "events",
    svgMarkup: calendarSVG,
    onClick: () => navigate("/events"),
    label: "Browse events",
  },
  ...(isLoggedIn
    ? [
        {
          classSuffix: "create-event",
          svgMarkup: plusCircleSVG,
          onClick: () => navigate("/create-event"),
          label: "Create event",
        },
      ]
    : []),
];
