import "../../../css/layout/navi.css";
import { t } from "../../i18n/i18n.js";
import { getCurrentAppLocation, navigate } from "../../routes/navigate.js";
import {
  getActiveDomainMetadata,
  getCurrentAllowedFeatures,
  getPrimaryFeature,
} from "../../config/domainFeatures.js";
import { getState } from "../../state/state.js";
import { normalizeNavPath } from "../../utils/navPath.js";
import { enableDragDrop, getNavOrder } from "./navigationDrag.js";

export interface NavItemConfig {
  href: string;
  label: string;
  feature?: string;
  roles?: string[];
}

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

const getCurrentUserRoles = (): string[] => {
  const state = getState();
  const authRoles = normalizeRoles(state.auth?.roles ?? state.roles);
  const userRoles = normalizeRoles(
    state?.userProfile?.roles ?? state?.user?.roles ?? state?.user?.role ?? state?.userProfile?.role
  );

  return [...new Set([...authRoles, ...userRoles])];
};

const isActiveNavPath = (href: string, currentPath: string): boolean => {
  const normalizedHref = normalizeNavPath(href);
  if (normalizedHref === "/") {
    return currentPath === "/";
  }
  return currentPath === normalizedHref || currentPath.startsWith(`${normalizedHref}/`);
};

/** Highlight current active link */
export const highlightActiveNav = (path: string, root: ParentNode = document): void => {
  const currentPath = normalizeNavPath(path);

  root.querySelectorAll<HTMLAnchorElement>("a.navigation__link").forEach((link) => {
    const href = link.getAttribute("href") || "";
    const isActive = isActiveNavPath(href, currentPath);
    link.classList.toggle("active", isActive);

    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
};

/** Handle navigation */
const handleNavigation = (event: MouseEvent, href: string): void => {
  event.preventDefault();
  if (!href) {
    console.error("🚨 handleNavigation received null href!");
    return;
  }
  navigate(href);
};

/** Create one navigation item */
const createNavItem = (href: string, label: string): HTMLLIElement => {
  const li = document.createElement("li");
  li.className = "navigation__item";

  // Start as non-draggable so normal clicks fire cleanly
  li.setAttribute("draggable", "false");

  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.className = "navigation__link";
  anchor.textContent = label;
  anchor.addEventListener("click", (e: MouseEvent) => handleNavigation(e, href));

  li.appendChild(anchor);
  return li;
};

/** Filter nav items according to the active domain's feature flags and user roles */
const getPermittedNavItems = (allNavItems: NavItemConfig[]): NavItemConfig[] => {
  const allowed: string[] = getCurrentAllowedFeatures();
  const userRoles = getCurrentUserRoles();

  return allNavItems.filter((item) => {
    if (item.roles && item.roles.length > 0) {
      const hasRoleAccess = item.roles.some((role) => userRoles.includes(role.toLowerCase()));
      if (!hasRoleAccess) {
        return false;
      }
    }

    // Domain-level feature gate
    if (allowed.includes("ALL")) {
      return true;
    }

    // Shared core items without a feature key are always shown
    if (!item.feature) {
      return true;
    }
    return allowed.includes(item.feature);
  });
};

/** Create navigation bar */
const createNav = (): HTMLDivElement => {
  // 1. Master list of navigation items mapped to feature keys
  const primaryFeature = getPrimaryFeature();
  const variantRoots: Record<string, string> = {
    farms: "/farms",
    baito: "/baitos",
    events: "/events",
    places: "/places",
    social: "/posts",
    chats: "/merechats",
    delivery: "/deliveries",
    admin: "/admin",
    storefront: "/storefront",
    pay: "/wallet",
    music: "/music",
    maps: "/maps",
  };

  const allNavItems: NavItemConfig[] = primaryFeature
    ? [
        { href: "/", label: t("nav.home", {}, "Home") },
        {
          href: variantRoots[primaryFeature] || "/",
          label: getActiveDomainMetadata().title,
        },
      ]
    : [
        { href: "/", label: t("nav.home", {}, "Home") },
        { href: "/dash", label: t("nav.dash", {}, "Dashboards") },
        { href: "/farms", label: t("nav.farms", {}, "Farms"), feature: "farms" },
        { href: "/grocery", label: t("nav.grocery", {}, "Grocery"), feature: "farms" },
        {
          href: "/storefront",
          label: t("nav.storefront", {}, "Storefront"),
          feature: "storefront",
        },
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
        { href: "/deliveries", label: t("nav.deliveries", {}, "Deliveries"), feature: "delivery" },
        { href: "/maps", label: t("nav.maps", {}, "Maps"), feature: "maps" },
        { href: "/music", label: t("nav.music", {}, "Music"), feature: "music" },
        { href: "/wallet", label: t("nav.wallet", {}, "Wallet"), feature: "pay" },
        { href: "/cart", label: t("nav.cart", {}, "Cart"), feature: "pay" },
        { href: "/my-orders", label: t("nav.orders", {}, "Orders"), feature: "pay" },
        { href: "/hashtags", label: t("nav.hashtags", {}, "Hashtags"), feature: "social" },
        { href: "/search", label: t("nav.search", {}, "Search"), feature: "social" },
        // {
        //   href: "/dash/farms",
        //   label: t("nav.farmdash", {}, "FarmDash"),
        //   feature: "farms",
        //   roles: ["farmer", "admin"],
        // },
      ];

  // 2. Filter available items based on domain permissions
  const defaultNavItems = getPermittedNavItems(allNavItems);

  // 3. Apply custom drag-and-drop ordering (stored in localStorage)
  const savedOrder = getNavOrder();
  let navItems = defaultNavItems;

  if (savedOrder) {
    navItems = savedOrder
      .map((href) => defaultNavItems.find((item) => item.href === href))
      .filter((item): item is NavItemConfig => Boolean(item));

    defaultNavItems.forEach((item) => {
      if (!navItems.find((i) => i.href === item.href)) {
        navItems.push(item);
      }
    });
  }

  const nav = document.createElement("div");
  nav.className = "navigation";

  const toggle = document.createElement("input");
  toggle.className = "toggle";
  toggle.type = "checkbox";
  toggle.id = "more";
  toggle.setAttribute("tabindex", "-1");

  const inner = document.createElement("div");
  inner.className = "navigation__inner";

  const ul = document.createElement("ul");
  ul.className = "navigation__list horizontal";

  navItems.forEach(({ href, label }) => ul.appendChild(createNavItem(href, label)));

  enableDragDrop(ul, toggle);

  const toggleLabelWrapper = document.createElement("div");
  toggleLabelWrapper.className = "navigation__toggle";

  const toggleLabel = document.createElement("label");
  toggleLabel.className = "navigation__link";
  toggleLabel.setAttribute("for", "more");
  toggleLabel.innerText = t("nav.more", {}, "More");

  toggleLabelWrapper.appendChild(toggleLabel);
  inner.appendChild(ul);
  inner.appendChild(toggleLabelWrapper);
  nav.appendChild(toggle);
  nav.appendChild(inner);

  highlightActiveNav(getCurrentAppLocation(), nav);

  return nav;
};

export { createNav, createNavItem };
