import { chatCircleSVG, cartSVG, notifSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import { openNotificationsModal } from "../../../services/notifications/notifModal.js";
import type { StickyActionFactory } from "./base.js";

export const mainActions: StickyActionFactory = ({
  isLoggedIn,
  unreadMessages,
  unreadNotifications,
}) => {
  if (!isLoggedIn) return [];
  return [
    {
      classSuffix: "stickychat",
      svgMarkup: chatCircleSVG,
      onClick: () => navigate("/merechats"),
      label: "Chats",
      badgeCount: unreadMessages,
    },
    {
      classSuffix: "cart",
      svgMarkup: cartSVG,
      onClick: () => navigate("/cart"),
      label: "Shopping cart",
    },
    {
      classSuffix: "notif",
      svgMarkup: notifSVG,
      onClick: openNotificationsModal,
      label: "Notifications",
      badgeCount: unreadNotifications,
    },
  ];
};
