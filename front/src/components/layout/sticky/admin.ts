import { settingsSVG, searchSVG, profileSVG } from "../../svgs/featherSVGs";
import { navigate } from "../../../routes/navigate.js";
import type { StickyActionFactory } from "./base.js";

export const adminActions: StickyActionFactory = ({ isLoggedIn }) =>
  isLoggedIn
    ? [
        {
          classSuffix: "admin-reports",
          svgMarkup: searchSVG,
          onClick: () => navigate("/admin/reports"),
          label: "Reports",
        },
        {
          classSuffix: "admin-users",
          svgMarkup: profileSVG,
          onClick: () => navigate("/admin/role-requests"),
          label: "Role requests",
        },
        {
          classSuffix: "admin-settings",
          svgMarkup: settingsSVG,
          onClick: () => navigate("/settings"),
          label: "Settings",
        },
      ]
    : [];
