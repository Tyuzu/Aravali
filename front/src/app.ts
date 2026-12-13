import { loadContent, getCurrentAppLocation, hydrateAuthState } from "./routes/index.js";
import { refreshToken } from "./api/apiAuth.js";
import { profileEnvironment, setEnvironment, EnvironmentData } from "./utils/app/env.js";
import { trackError, showApplicationError } from "./utils/app/errors.js";
import {
  navigate,
  prepareExternalNavigation,
  finishNavigation,
  getNavigationGeneration,
} from "./routes/navigate.js";

/* =========================================================
   UTILITIES
========================================================= */
function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/* =========================================================
   ACCESSIBILITY
========================================================= */
function focusMainContent(): void {
  const content = document.getElementById("content");
  if (!content) {
    return;
  }

  if (!content.hasAttribute("tabindex")) {
    content.setAttribute("tabindex", "-1");
  }

  try {
    content.focus({ preventScroll: true });
  } catch {
    content.focus();
  }
}

/* =========================================================
   GLOBAL SPA NAVIGATION
========================================================= */
export function isModifiedClick(event: MouseEvent): boolean {
  return event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0;
}

export function isSpecialLink(anchor: HTMLAnchorElement): boolean {
  const href = anchor.getAttribute("href");
  if (!href) {
    return true;
  }

  if (
    anchor.target === "_blank" ||
    anchor.hasAttribute("download") ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:") ||
    href.startsWith("javascript:")
  ) {
    return true;
  }

  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

export function isSpaRoute(href: string | null): boolean {
  if (!href) {
    return false;
  }
  return href.startsWith("/") || href.startsWith("#/");
}

export function setupGlobalNavigation(): void {
  document.addEventListener("click", (event: MouseEvent) => {
    const target = event.target;
    const anchor = target instanceof Element ? target.closest("a") : null;
    if (!anchor) {
      return;
    }

    if (isModifiedClick(event)) {
      return;
    }
    if (isSpecialLink(anchor)) {
      return;
    }

    const href = anchor.getAttribute("href");
    if (!href) {
      return;
    }

    if (href.startsWith("#") && !href.startsWith("#/")) {
      return;
    }
    if (!isSpaRoute(href)) {
      return;
    }

    event.preventDefault();
    navigate(href).catch((error: unknown) => {
      trackError(toError(error), {
        type: "navigation_failure",
        path: href,
      });
    });
  });
}

/* =========================================================
   HISTORY / BACK / FORWARD
========================================================= */
export function setupHistoryNavigation(): void {
  window.addEventListener("popstate", async () => {
    const navigationId = prepareExternalNavigation();
    try {
      await loadContent(getCurrentAppLocation(), navigationId);
      if (navigationId === getNavigationGeneration()) {
        focusMainContent();
      }
    } catch (error: unknown) {
      trackError(toError(error), { type: "popstate_navigation_failure" });
    } finally {
      finishNavigation(navigationId);
    }
  });

  window.addEventListener("pageshow", async (event: PageTransitionEvent) => {
    if (!event.persisted) {
      return;
    }
    let navigationId: number | null = null;
    try {
      hydrateAuthState(true);
      navigationId = prepareExternalNavigation();
      await loadContent(getCurrentAppLocation(), navigationId);
      if (navigationId === getNavigationGeneration()) {
        focusMainContent();
      }
    } catch (error: unknown) {
      trackError(toError(error), { type: "pageshow_navigation_failure" });
    } finally {
      if (navigationId !== null) {
        finishNavigation(navigationId);
      }
    }
  });
}

/* =========================================================
   TYPES & EXTENSIONS
========================================================= */
declare global {
  interface Window {
    __env?: EnvironmentData;
  }
}

/* =========================================================
   CONSTANTS & STATE
========================================================= */
let offlineTimer: ReturnType<typeof setTimeout> | null = null;

/* =========================================================
   OFFLINE / ONLINE MONITORING
========================================================= */
function toggleOfflineBanner(isOffline: boolean): void {
  const currentEnv = window.__env || profileEnvironment();
  const updatedEnvironment: EnvironmentData = {
    ...currentEnv,
    online: !isOffline,
  };
  setEnvironment(updatedEnvironment);

  if (offlineTimer !== null) {
    clearTimeout(offlineTimer);
  }

  offlineTimer = setTimeout(() => {
    let banner = document.getElementById("offline-banner") as HTMLElement | null;

    if (isOffline) {
      if (banner) {
        return;
      }

      banner = document.createElement("div");
      banner.id = "offline-banner";
      banner.setAttribute("role", "status");
      banner.setAttribute("aria-live", "polite");
      banner.setAttribute("data-offline", "true");

      Object.assign(banner.style, {
        position: "fixed",
        top: "0",
        left: "0",
        right: "0",
        background: "#b00020",
        color: "#fff",
        textAlign: "center",
        padding: "0.6rem 1rem",
        zIndex: "9999",
        fontSize: "0.9rem",
        fontWeight: "600",
        boxSizing: "border-box",
      });

      banner.textContent = "You are offline. Some features may not be available.";
      document.body.appendChild(banner);
    } else {
      if (!banner) {
        return;
      }

      banner.textContent = "Connection restored.";
      banner.style.background = "#137333";

      const targetBanner = banner;
      setTimeout(() => {
        targetBanner?.remove();
      }, 1500);
    }
  }, 250);
}

window.addEventListener("offline", () => toggleOfflineBanner(true));
window.addEventListener("online", () => toggleOfflineBanner(false));

/* =========================================================
   GLOBAL ERROR TRACKING
========================================================= */
window.addEventListener("error", (event: ErrorEvent) => {
  trackError(event.error || new Error(event.message || "Unknown error"), {
    type: "uncaught_error",
    filename: event.filename,
    line: event.lineno,
    column: event.colno,
  });
});

window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
  trackError(toError(event.reason) || new Error("Unhandled promise rejection"), {
    type: "unhandled_rejection",
  });
});

/* =========================================================
   IDEMPOTENT STARTUP WRAPPER
========================================================= */
let applicationStartupPromise: Promise<void> | null = null;
let applicationStartupState: "idle" | "starting" | "started" | "failed" = "idle";

export function startApplication(): Promise<void> {
  if (applicationStartupState === "starting" && applicationStartupPromise) {
    return applicationStartupPromise;
  }
  if (applicationStartupState === "started") {
    return applicationStartupPromise || Promise.resolve();
  }

  applicationStartupState = "starting";
  applicationStartupPromise = initializeApplication();
  return applicationStartupPromise;
}

function scheduleDeferredStartupTasks(): void {
  const initDeferredTasks = (): void => {
    // The initial route already performs the essential layout hydration.
    // Additional layout refreshes are triggered by state subscriptions and navigation.
    void Promise.all([
      import("./utils/app/sw-register.js"),
      import("./utils/app/performance.js"),
      import("./i18n/i18n.js"),
    ])
      .then(([serviceWorkerModule, performanceModule, i18nModule]) => {
        serviceWorkerModule.setupServiceWorker();
        performanceModule.setupPerformanceMonitoring();

        const lang = i18nModule.detectLanguage();
        void i18nModule.setLanguage(lang).catch((error: unknown) => {
          trackError(toError(error), { type: "language_init_failure" });
        });
      })
      .catch((error: unknown) => {
        trackError(toError(error), { type: "deferred_startup_failure" });
      });
  };

  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(initDeferredTasks, { timeout: 2000 });
  } else {
    setTimeout(initDeferredTasks, 200);
  }
}

async function initializeApplication(): Promise<void> {
  try {
    if ("scrollRestoration" in history) {
      history.scrollRestoration = "manual";
    }

    // Stage 1: synchronous state hydration must finish before route guards run.
    hydrateAuthState(true);
    profileEnvironment();

    // Start auth hydration without blocking public route rendering. Route guards
    // await this shared refresh operation when authentication is required.
    const authRefreshPromise = refreshToken().catch((error: unknown) => {
      trackError(toError(error), { type: "auth_refresh_failure" });
      return false;
    });

    const initialLocation = getCurrentAppLocation();
    const navigationId = prepareExternalNavigation();
    try {
      await loadContent(initialLocation || "/", navigationId);
    } finally {
      finishNavigation(navigationId);
    }

    // Retain the refresh promise so startup does not discard auth work.
    void authRefreshPromise;

    // Stage 2: navigation and initial route/guard execution.
    setupGlobalNavigation();
    setupHistoryNavigation();

    applicationStartupState = "started";

    if (!navigator.onLine) {
      toggleOfflineBanner(true);
    }

    // Stages 3-4: translations and non-critical layout/performance setup run later.
    scheduleDeferredStartupTasks();
  } catch (error) {
    applicationStartupState = "failed";
    applicationStartupPromise = null;
    trackError(toError(error), { type: "init_failure" });
    showApplicationError();
  }
}

/* =========================================================
   STARTUP EXECUTION
========================================================= */
if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", () => startApplication(), { once: true });
} else {
  startApplication();
}
