import { shopBagSVG, cartSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const storefrontActions: StickyActionFactory = ({ isLoggedIn }) =>
  isLoggedIn
    ? [
        {
          classSuffix: "storefront",
          svgMarkup: shopBagSVG,
          onClick: () => navigate("/storefront"),
          label: "My storefront",
        },
        {
          classSuffix: "cart",
          svgMarkup: cartSVG,
          onClick: () => navigate("/cart"),
          label: "Shopping cart",
        },
      ]
    : [];
