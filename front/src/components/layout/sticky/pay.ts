import { cardSVG, cartSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const payActions: StickyActionFactory = ({ isLoggedIn }) =>
  isLoggedIn
    ? [
        {
          classSuffix: "wallet",
          svgMarkup: cardSVG,
          onClick: () => navigate("/wallet"),
          label: "Wallet",
        },
        {
          classSuffix: "cart",
          svgMarkup: cartSVG,
          onClick: () => navigate("/cart"),
          label: "Shopping cart",
        },
      ]
    : [];
