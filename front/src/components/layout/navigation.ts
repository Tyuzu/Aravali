import "../../../css/layout/navi.css";
import { t } from "../../i18n/i18n.js";
import { getCurrentAppLocation, navigate } from "../../routes/navigate.js";
import { getCurrentAllowedFeatures, getPrimaryFeature } from "../../config/domainFeatures.js";
import { getState } from "../../state/state.js";
import { normalizeNavPath } from "../../utils/navPath.js";
import { enableDragDrop, getNavOrder } from "./navigationDrag.js";

export interface NavItemConfig {
  href: string;
  label: string;
  feature?: string;
  roles?: string[];
}

let toggleCounter = 0;

const normalizeRoles = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .filter((role): role is string => typeof role === "string" && role.trim().length > 0)
      .map((role) => role.trim().toLowerCase());
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed.toLowerCase()] : [];
  }

  return [];
};

const getCurrentUserRoles = (): Set<string> => {
  const state = getState();
  const authRoles = normalizeRoles(state?.auth?.roles ?? state?.roles);
  const userRoles = normalizeRoles(
    state?.userProfile?.roles ??
      state?.user?.roles ??
      state?.user?.role ??
      state?.userProfile?.role
  );

  return new Set([...authRoles, ...userRoles]);
};

const isActiveNavPath = (href: string, currentPath: string): boolean => {
  const normalizedHref = normalizeNavPath(href);
  if (normalizedHref === "/") {
    return currentPath === "/";
  }
  return currentPath === normalizedHref || currentPath.startsWith(`${normalizedHref}/`);
};

/** Highlight the active navigation link within `root` */
export const highlightActiveNav = (path: string, root: ParentNode = document): void => {
  const currentPath = normalizeNavPath(path);

  root.querySelectorAll<HTMLAnchorElement>("a.navigation__link").forEach((link) => {
    const href = link.getAttribute("href") ?? "";
    const isActive = isActiveNavPath(href, currentPath);

    link.classList.toggle("active", isActive);
    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
};

const handleNavigation = (event: MouseEvent, href: string): void => {
  // Allow modifier clicks (new tab / middle click) to behave natively
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
    return;
  }

  event.preventDefault();
  if (!href) {
    console.error("🚨 handleNavigation received an empty href");
    return;
  }
  navigate(href);
};

/** Create a single navigation list item */
export const createNavItem = (href: string, label: string): HTMLLIElement => {
  const li = document.createElement("li");
  li.className = "navigation__item";
  // Keep non-draggable by default so standard click navigation is reliable
  li.setAttribute("draggable", "false");

  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.className = "navigation__link";
  anchor.textContent = label;
  anchor.addEventListener("click", (event: MouseEvent) => handleNavigation(event, href));
  // Keep the anchor itself from starting a native browser link drag.
  // Reordering is handled exclusively by navigationDrag.ts on the <li>.
  anchor.setAttribute("draggable", "false");

  li.appendChild(anchor);
  return li;
};

/** Filter nav items by active domain feature flags and user roles */
const getPermittedNavItems = (allNavItems: NavItemConfig[]): NavItemConfig[] => {
  const allowedFeatures = new Set(getCurrentAllowedFeatures());
  const hasAllFeatures = allowedFeatures.has("ALL");
  const userRoles = getCurrentUserRoles();

  return allNavItems.filter((item) => {
    if (item.roles && item.roles.length > 0) {
      const hasRoleAccess = item.roles.some((role) => userRoles.has(role.trim().toLowerCase()));
      if (!hasRoleAccess) {
        return false;
      }
    }

    if (hasAllFeatures || !item.feature) {
      return true;
    }

    return allowedFeatures.has(item.feature);
  });
};

/** Apply saved drag-and-drop order while appending any newly permitted items */
const applySavedNavOrder = (
  items: NavItemConfig[],
  savedOrder: string[] | null | undefined
): NavItemConfig[] => {
  if (!savedOrder || savedOrder.length === 0) {
    return items;
  }

  const byHref = new Map<string, NavItemConfig>();
  for (const item of items) {
    if (!byHref.has(item.href)) {
      byHref.set(item.href, item);
    }
  }

  const ordered: NavItemConfig[] = [];
  const seen = new Set<string>();

  for (const href of savedOrder) {
    const match = byHref.get(href);
    if (match && !seen.has(match.href)) {
      ordered.push(match);
      seen.add(match.href);
    }
  }

  for (const item of items) {
    if (!seen.has(item.href)) {
      ordered.push(item);
      seen.add(item.href);
    }
  }

  return ordered;
};

const buildMasterNavItems = (hasPrimaryFeature: boolean): NavItemConfig[] => {
  const baseItems: NavItemConfig[] = [
    { href: "/", label: t("nav.home", {}, "Home") },
    { href: "/dash", label: t("nav.dash", {}, "Dashboards") },
  ];

  if (hasPrimaryFeature) {
    return baseItems;
  }

  return [
    ...baseItems,
    { href: "/grocery", label: t("nav.grocery", {}, "Grocery"), feature: "farms" },
    { href: "/farms", label: t("nav.farms", {}, "Farms"), feature: "farms" },
    { href: "/storefront", label: t("nav.storefront", {}, "Storefront"), feature: "storefront" },
    { href: "/recipes", label: t("nav.recipes", {}, "Recipes"), feature: "farms" },
    { href: "/places", label: t("nav.places", {}, "Places"), feature: "places" },
    { href: "/itinerary", label: t("nav.itineraries", {}, "Itinerary"), feature: "places" },
    { href: "/events", label: t("nav.events", {}, "Events"), feature: "events" },
    { href: "/vendors", label: t("nav.vendors", {}, "Vendors"), feature: "events" },
    { href: "/products", label: t("nav.products", {}, "Products"), feature: "farms" },
    { href: "/tools", label: t("nav.tools", {}, "Tools"), feature: "farms" },
    { href: "/baitos", label: t("nav.baitos", {}, "Baitos"), feature: "baito" },
    { href: "/hire", label: t("nav.hire", {}, "Workers"), feature: "baito" },
    { href: "/posts", label: t("nav.posts", {}, "Posts"), feature: "social" },
    { href: "/artists", label: t("nav.artists", {}, "Artists"), feature: "events" },
    { href: "/newchats", label: t("nav.newchats", {}, "Newchats"), feature: "chats" },
    { href: "/merechats", label: t("nav.merechats", {}, "Merechats"), feature: "chats" },
    { href: "/maps", label: t("nav.maps", {}, "Maps"), feature: "maps" },
    { href: "/music", label: t("nav.music", {}, "Music"), feature: "music" },
    { href: "/wallet", label: t("nav.wallet", {}, "Wallet"), feature: "pay" },
    { href: "/cart", label: t("nav.cart", {}, "Cart"), feature: "pay" },
    { href: "/deliveries", label: t("nav.deliveries", {}, "Deliveries"), feature: "delivery" },
    { href: "/my-orders", label: t("nav.orders", {}, "Orders"), feature: "pay" },
    { href: "/hashtags", label: t("nav.hashtags", {}, "Hashtags"), feature: "social" },
    { href: "/search", label: t("nav.search", {}, "Search"), feature: "social" },
  ];
};

const createMoreToggle = (
  toggleId: string
): { checkbox: HTMLInputElement; wrapper: HTMLDivElement } => {
  const checkbox = document.createElement("input");
  checkbox.className = "toggle";
  checkbox.type = "checkbox";
  checkbox.id = toggleId;
  checkbox.setAttribute("tabindex", "-1");

  const wrapper = document.createElement("div");
  wrapper.className = "navigation__toggle";

  const label = document.createElement("label");
  label.className = "navigation__link";
  label.htmlFor = toggleId;
  label.textContent = t("nav.more", {}, "More");

  wrapper.appendChild(label);
  return { checkbox, wrapper };
};

/** Create and initialize the navigation bar */
const createNav = (): HTMLDivElement => {
  const permittedItems = getPermittedNavItems(buildMasterNavItems(Boolean(getPrimaryFeature())));
  const navItems = applySavedNavOrder(permittedItems, getNavOrder());

  const nav = document.createElement("div");
  nav.className = "navigation";

  const toggleId = `nav-more-${++toggleCounter}`;
  const { checkbox, wrapper: toggleLabelWrapper } = createMoreToggle(toggleId);

  const inner = document.createElement("div");
  inner.className = "navigation__inner";

  const ul = document.createElement("ul");
  ul.className = "navigation__list horizontal";

  const fragment = document.createDocumentFragment();
  for (const { href, label } of navItems) {
    fragment.appendChild(createNavItem(href, label));
  }
  ul.appendChild(fragment);

  enableDragDrop(ul, checkbox);

  inner.appendChild(ul);
  inner.appendChild(toggleLabelWrapper);
  nav.appendChild(checkbox);
  nav.appendChild(inner);

  highlightActiveNav(getCurrentAppLocation(), nav);

  return nav;
};

export { createNav };