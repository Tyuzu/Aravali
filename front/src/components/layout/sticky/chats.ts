import { chatCircleSVG, chatSqSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const chatsActions: StickyActionFactory = ({ isLoggedIn, unreadMessages }) =>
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
          classSuffix: "new-chat",
          svgMarkup: chatSqSVG,
          onClick: () => navigate("/newchats"),
          label: "New chat",
        },
      ]
    : [];
