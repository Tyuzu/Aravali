import { beginNavigationRequestScope, endNavigationRequestScope } from "../api/apiAuth.js";
import { saveScroll } from "../state/state.js";
import { track } from "../services/activity/metrics.js";
import {
    parseAppLocation as parseCanonicalLocation,
    toBrowserTarget as toCanonicalBrowserTarget,
    normalizeRoutePath,
    type AppLocation
} from "./location.js";

export interface ParsedLocation extends AppLocation {}

export interface NavigateOptions {
    storeRedirect?: boolean;
    replace?: boolean;
}

let loadContentHandler: ((location: string, navigationId: number) => Promise<unknown>) | null = null;
let navigationGeneration = 0;
let activeRequestScope: AbortController | null = null;

export function registerContentLoader(loader: (location: string, navigationId?: number) => Promise<unknown>): void {
    loadContentHandler = loader;
}

export function getIsNavigating(): boolean {
    return navigationGeneration > 0 && activeRequestScope !== null && !activeRequestScope.signal.aborted;
}

export function getNavigationGeneration(): number {
    return navigationGeneration;
}

export function isCurrentNavigation(navigationId: number): boolean {
    return navigationId === navigationGeneration;
}

export function getCurrentNavigationSignal(): AbortSignal {
    if (!activeRequestScope) {
        activeRequestScope = beginNavigationRequestScope();
    }
    return activeRequestScope.signal;
}

export function getCurrentAppLocation(): string {
    if (window.location.hash.startsWith("#/")) {
        return window.location.hash.slice(1);
    }
    return window.location.pathname + window.location.search;
}

export function parseAppLocation(rawLocation?: string): ParsedLocation {
    return parseCanonicalLocation(rawLocation);
}

export function toBrowserTarget(target?: string, mode: "hash" | "history" = "history"): string {
    return toCanonicalBrowserTarget(target, mode);
}

export async function navigate(path: string, options: NavigateOptions = {}): Promise<void> {
    const { storeRedirect = false, replace = false } = options;
    if (!path) return;

    const target = String(path).trim();
    const current = getCurrentAppLocation();
    const currentParsed = parseAppLocation(current);
    const targetParsed = parseAppLocation(target);

    if (currentParsed.fullPath === targetParsed.fullPath && currentParsed.mode === targetParsed.mode) {
        return;
    }

    const navigationId = ++navigationGeneration;

    if (activeRequestScope) activeRequestScope.abort();
    activeRequestScope = beginNavigationRequestScope();

    const main = document.getElementById("content");
    if (main) saveScroll(main, current);

    if (
        storeRedirect &&
        currentParsed.path !== "/" &&
        currentParsed.path !== "/login" &&
        currentParsed.path !== "/logout"
    ) {
        sessionStorage.setItem("redirectAfterLogin", current);
    }

    const browserTarget = targetParsed.browserTarget;
    if (replace) {
        history.replaceState({ navigationId }, "", browserTarget);
    } else {
        history.pushState({ navigationId }, "", browserTarget);
    }

    try {
        if (loadContentHandler) {
            await loadContentHandler(getCurrentAppLocation(), navigationId);
        }
        if (navigationId === navigationGeneration) {
            activeRequestScope = null;
            track("pageview", { path: getCurrentAppLocation(), navigationId });
        }
    } catch (error) {
        if (navigationId === navigationGeneration) {
            console.error("Navigation rendering failed:", error);
        }
        throw error;
    } finally {
        if (navigationId === navigationGeneration) {
            endNavigationRequestScope();
        }
    }
}

export function prepareExternalNavigation(): number {
    const navigationId = ++navigationGeneration;
    if (activeRequestScope) activeRequestScope.abort();
    activeRequestScope = beginNavigationRequestScope();
    return navigationId;
}

export function finishNavigation(navigationId: number): void {
    if (navigationId === navigationGeneration) {
        if (activeRequestScope) endNavigationRequestScope(activeRequestScope);
        activeRequestScope = null;
    }
}

export { normalizeRoutePath };