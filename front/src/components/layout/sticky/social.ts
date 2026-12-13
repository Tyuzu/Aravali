import { chatCircleSVG, searchSVG, profileSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const socialActions: StickyActionFactory = ({ isLoggedIn, unreadMessages }) =>
  isLoggedIn
    ? [
        {
          classSuffix: "stickychat",
          svgMarkup: chatCircleSVG,
          onClick: () => navigate("/merechats"),
          label: "Chats",
          badgeCount: unreadMessages,
        },
        {
          classSuffix: "social-feed",
          svgMarkup: searchSVG,
          onClick: () => navigate("/posts"),
          label: "Social feed",
        },
        {
          classSuffix: "profile",
          svgMarkup: profileSVG,
          onClick: () => navigate("/profile"),
          label: "Profile",
        },
      ]
    : [];
