import { createheader } from "../components/layout/header.js";
import { createNav, highlightActiveNav } from "../components/layout/navigation.js";
import { Footer } from "../components/layout/footer.js";
import LoadingSpinner from "../components/ui/LoadingSpinner.js";
import { createElement } from "../components/createElement.js";
import { render } from "./routerV2.js";
import { getState, setState, restoreScroll, subscribe } from "../state/state.js";
import { track } from "../services/activity/metrics.js";
import { startPerfMonitoring } from "../services/activity/perfMonitor.js";
import { normalizeStoredRedirect } from "../utils/navPath.js";
import {
  getCurrentAppLocation,
  parseAppLocation,
  toBrowserTarget,
  navigate,
  registerContentLoader,
  isCurrentNavigation,
  getNavigationGeneration,
} from "./navigate.js";
import { createSecondaryNav, SecondaryNavElement } from "../components/layout/secNav.js";
import { getPrimaryFeature, getVariantNavigation } from "../config/domainFeatures.js";

/* Re-export navigation utilities for external modules */
export { getCurrentAppLocation, parseAppLocation, navigate } from "./navigate.js";

/* =========================================================
   TYPES & INTERFACES
========================================================= */
interface LayoutElements {
  header: HTMLElement | null;
  nav: HTMLElement | null;
  secnav: HTMLElement | null;
  main: HTMLElement | null;
  footer: HTMLElement | null;
}

interface RouteRedirectResult {
  redirect?: string;
  [key: string]: unknown;
}

/* =========================================================
   LAYOUT STATE & ELEMENTS CACHE
========================================================= */
const layoutState = {
  isHydrated: false,
  headerRendered: false,
  navRendered: false,
  secnavRendered: false,
  footerRendered: false,
};

const elements: LayoutElements = {
  header: null,
  nav: null,
  secnav: null,
  footer: null,
  main: null,
};

let pageLoadingIndicator: HTMLElement | null = null;
let pageLoadingIndicatorTimer: number | null = null;

function showPageLoadingIndicator(): void {
  if (pageLoadingIndicator || pageLoadingIndicatorTimer !== null) {
    return;
  }

  pageLoadingIndicatorTimer = window.setTimeout(() => {
    pageLoadingIndicatorTimer = null;
    if (pageLoadingIndicator?.isConnected) {
      return;
    }

    const indicator = document.createElement("div");
    indicator.id = "page-navigation-loader";
    indicator.className = "page-navigation-loader";
    indicator.setAttribute("role", "status");
    indicator.setAttribute("aria-live", "polite");
    indicator.setAttribute("aria-busy", "true");
    indicator.appendChild(LoadingSpinner.createElement());

    const root = document.body || document.documentElement;
    if (root) {
      root.appendChild(indicator);
      pageLoadingIndicator = indicator;
    }
  }, 300);
}

function hidePageLoadingIndicator(): void {
  if (pageLoadingIndicatorTimer !== null) {
    window.clearTimeout(pageLoadingIndicatorTimer);
    pageLoadingIndicatorTimer = null;
  }
  if (pageLoadingIndicator) {
    pageLoadingIndicator.remove();
    pageLoadingIndicator = null;
  }
}

function getElements(): LayoutElements {
  if (!elements.main) {
    elements.header = document.getElementById("pageheader");
    elements.nav = document.getElementById("primary-nav");
    elements.secnav = document.getElementById("secnav");
    elements.main = document.getElementById("content");
    elements.footer = document.getElementById("pagefooter");
  }
  return elements;
}

/* =========================================================
   LAYOUT RENDERERS (UNIFIED)
========================================================= */
function renderHeader(force = false): void {
  const { header } = getElements();
  if (!header) {
    return;
  }

  if (!layoutState.headerRendered || force) {
    createheader();
    layoutState.headerRendered = true;
  }
}

function renderNav(force = false): void {
  const { nav } = getElements();
  if (!nav) {
    return;
  }

  if (getPrimaryFeature()) {
    nav.replaceChildren();
    nav.hidden = true;
    layoutState.navRendered = true;
    return;
  }

  nav.hidden = false;
  if (!layoutState.navRendered || force) {
    const nextNav = createNav();
    if (nextNav) {
      nav.replaceChildren(nextNav);
    }
    layoutState.navRendered = true;
  }
}

function normalizeRoles(value: unknown): string[] {
  const values = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return [...new Set(values.map((role) => String(role).trim().toLowerCase()).filter(Boolean))];
}

function renderSecNav(force = false): void {
  const { secnav } = getElements();
  if (!secnav) {
    return;
  }

  if (!layoutState.secnavRendered || force) {
    const existing = secnav.firstElementChild as SecondaryNavElement | null;
    existing?._cleanupDrag?.();

    const primaryFeature = getPrimaryFeature();
    if (!primaryFeature) {
      secnav.replaceChildren();
      layoutState.secnavRendered = true;
      return;
    }

    const state = getState();
    const userRoles = normalizeRoles(
      [
        ...(Array.isArray(state.auth?.roles) ? state.auth.roles : []),
        ...(Array.isArray(state.roles) ? state.roles : []),
        state.auth?.user?.role,
        state.user?.role,
        state.userProfile?.role,
      ].flat(Infinity)
    );

    const items = getVariantNavigation(primaryFeature)
      .filter((item) => {
        if (!item.roles?.length) {
          return true;
        }
        return item.roles.some((role) => userRoles.includes(role.toLowerCase()));
      })
      .map(({ label, href }) => ({ label, href }));

    const nextNav = createSecondaryNav(items);
    secnav.replaceChildren(...(nextNav ? [nextNav] : []));
    layoutState.secnavRendered = true;
  }
}

function renderFooter(force = false): void {
  const { footer } = getElements();
  if (!footer) {
    return;
  }

  if (!layoutState.footerRendered || force) {
    const nextFooter = Footer();
    if (nextFooter) {
      footer.replaceChildren(nextFooter);
    }
    layoutState.footerRendered = true;
  }
}

function updateLayout(force = false): void {
  renderHeader(force);
  renderNav(force);
  renderSecNav(force);
  renderFooter(force);
}

/* =========================================================
   AUTH HYDRATION
========================================================= */
export function hydrateAuthState(force = false): void {
  if (layoutState.isHydrated && !force) {
    return;
  }

  const state = getState() || {};
  const auth = state.auth || {};

  // Access tokens are memory-only. Stored user/profile data is for display and
  // must not be treated as proof that the current browser has an authenticated session.
  setState(
    {
      token: null,
      auth: {
        ...auth,
        accessToken: null,
        isAuthenticated: false,
        user: null,
        loading: true,
        status: "refreshing",
      },
    },
    false
  );

  layoutState.isHydrated = true;
}

/* =========================================================
   CONTENT LOADING & ROUTING
========================================================= */
export async function loadContent(
  rawLocation: string = getCurrentAppLocation(),
  navigationId: number = getNavigationGeneration(),
  { redirectDepth = 0 }: { redirectDepth?: number } = {}
): Promise<unknown> {
  const { main } = getElements();
  if (!main) {
    throw new Error("SPA content container #content was not found.");
  }

  showPageLoadingIndicator();
  main.replaceChildren(
    createElement(
      "div",
      {
        class: "route-loading-skeleton",
        role: "status",
        "aria-live": "polite",
        "aria-label": "Loading page",
      },
      [createElement("span", { class: "sr-only" }, ["Loading…"])]
    )
  );

  try {
    hydrateAuthState();
    updateLayout(false);

    const parsed = parseAppLocation(rawLocation);
    let result = await render(parsed.fullPath, main);

    if (
      (result as unknown as { status?: string }).status === "aborted" &&
      isCurrentNavigation(navigationId) &&
      redirectDepth < 10
    ) {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      result = await render(parsed.fullPath, main);
    }

    if (!isCurrentNavigation(navigationId)) {
      return result;
    }

    /* --- ROUTER REDIRECT HANDLING --- */
    const routeResult = result as RouteRedirectResult;
    if (routeResult && typeof routeResult.redirect === "string" && routeResult.redirect) {
      if (redirectDepth >= 10) {
        throw new Error("Too many consecutive route redirects.");
      }

      const browserTarget = toBrowserTarget(routeResult.redirect, parsed.mode);
      history.replaceState(null, "", browserTarget);

      track("route_redirect", {
        from: parsed.fullPath,
        to: routeResult.redirect,
      });

      return loadContent(getCurrentAppLocation(), navigationId, {
        redirectDepth: redirectDepth + 1,
      });
    }

    /* --- NAVIGATION UI --- */
    highlightActiveNav(parsed.path);

    /* --- SCROLL RESTORATION --- */
    requestAnimationFrame(() => {
      restoreScroll(main, getCurrentAppLocation());
    });

    return result;
  } finally {
    hidePageLoadingIndicator();
  }
}

// Register loader with navigate module to avoid circular dependency
registerContentLoader((location, navigationId) => loadContent(location, navigationId));

/* =========================================================
   INITIAL RENDER API
========================================================= */
export async function renderPage(): Promise<void> {
  startPerfMonitoring();
  await loadContent(getCurrentAppLocation());
}

/* =========================================================
   AUTH REACTIVITY & CROSS-TAB SYNC
========================================================= */
subscribe("isLoggedIn", () => {
  updateLayout(true);
  loadContent(getCurrentAppLocation()).catch((error) => {
    console.error("[AUTH] Failed to refresh UI after authentication change:", error);
  });
});

subscribe("token", (token: unknown) => {
  updateLayout(true);

  if (!token) {
    return;
  }

  const current = parseAppLocation(getCurrentAppLocation());
  if (current.path !== "/login") {
    return;
  }

  const redirect = normalizeStoredRedirect(sessionStorage.getItem("redirectAfterLogin"));
  sessionStorage.removeItem("redirectAfterLogin");

  const target = redirect || "/";

  queueMicrotask(() => {
    navigate(target, { replace: true }).catch((error) => {
      console.error("Post-login redirect failed:", error);
    });
  });
});

subscribe("lang", async (language: unknown) => {
  try {
    const previousLanguage = document.documentElement.lang || "";
    if (typeof language === "string" && previousLanguage === language) {
      updateLayout(true);
      return;
    }
    updateLayout(true);
    await loadContent(getCurrentAppLocation());
  } catch (error) {
    console.error("[LANG] Failed to refresh UI after language change:", error);
  }
});

window.addEventListener("storage", (event: StorageEvent) => {
  if (event.key === "token" || event.key === "user") {
    hydrateAuthState(true);
    updateLayout(true);
  }

  if (event.key === "lang") {
    updateLayout(true);
    loadContent(getCurrentAppLocation()).catch((error) => {
      console.error("[LANG] Failed to re-render after storage language change:", error);
    });
  }
});
