import "../../../css/subpages/sda.css";
import { createElement } from "../../components/createElement.js";
import { t } from "../../i18n/i18n.js";
import { fetchAdPayload, trackImpression, trackClick } from "./sdaAPI";

// --- Types & Interfaces ---

export type AdLayout = "horizontal" | "vertical" | "banner" | "compact";

export type AdFetcher = (slotEl: HTMLElement) => Promise<void> | void;

export interface RawAdPayload {
  id?: string;
  ID?: string;
  link?: string;
  Link?: string;
  image?: string;
  Image?: string;
  title?: string;
  Title?: string;
  description?: string;
  Description?: string;
  badge?: string;
  Badge?: string;
  cta?: string;
  CTA?: string;
}

export interface AdData {
  id: string;
  link: string;
  image: string;
  title: string;
  description: string;
  badge: string;
  cta: string;
}

export interface AdConfig {
  adNetworkInit?: AdFetcher | null;
  fallbackNetworks?: AdFetcher[];
  refreshInterval?: number;
  debug?: boolean;
}

export interface AdEmbedOptions {
  category?: string;
  layout?: AdLayout;
  classes?: string;
  fallbackText?: string;
  adNetworkInit?: AdFetcher | null;
  fallbackNetworks?: AdFetcher[];
  refreshInterval?: number;
  width?: string | number;
  height?: string | number;
  debug?: boolean;
}

// --- Global State ---

let adCounter = 0;

const adConfigs = new WeakMap<HTMLElement, AdConfig>();
const adRefreshTimers = new WeakMap<HTMLElement, ReturnType<typeof setInterval>>();
const LOCAL_AD_FALLBACK_IMAGE = "/images/local-restaurant-placeholder.svg";

function getSafeAdImage(imageUrl: string | undefined): string {
  if (!imageUrl) {
    return LOCAL_AD_FALLBACK_IMAGE;
  }

  return /placehold\.co|doubleclick|googlesyndication|ads|adserver|googletagmanager/i.test(imageUrl)
    ? LOCAL_AD_FALLBACK_IMAGE
    : imageUrl;
}

/**
 * Resolves current page context from options or window.location.
 */
function resolvePageContext(page?: string): string {
  if (page && page !== "home" && page !== "auto") {
    return page;
  }
  if (typeof window !== "undefined" && window.location) {
    const path = window.location.pathname.replace(/^\/|\/$/g, "");
    if (path) {
      return path.split("/")[0];
    }
  }
  return "home";
}

/**
 * Secondary Observer for IAB-Compliant Impression Tracking.
 * Triggers beacon ONLY when ad is >= 50% visible in the viewport.
 */
const impressionObserver: IntersectionObserver | null =
  typeof window !== "undefined" && "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
              const slotEl = entry.target as HTMLElement;
              const adId = slotEl.getAttribute("data-ad-id");
              const tracked = slotEl.getAttribute("data-impression-tracked");

              if (adId && tracked !== "true") {
                slotEl.setAttribute("data-impression-tracked", "true");
                trackImpression(adId);
                impressionObserver?.unobserve(slotEl);
              }
            }
          });
        },
        { threshold: 0.5 }
      )
    : null;

/**
 * Default internal fetcher connecting directly to Go backend.
 */

async function defaultAdNetworkFetcher(slotEl: HTMLElement): Promise<void> {
  const page = slotEl.getAttribute("data-page") || "home";
  const position = slotEl.getAttribute("data-position") || "";
  const category = slotEl.getAttribute("data-category") || "";

  const rawData = (await fetchAdPayload({ page, position, category })) as RawAdPayload;

  const adData: AdData = {
    id: rawData.id || rawData.ID || "",
    link: rawData.link || rawData.Link || "",
    image: getSafeAdImage(rawData.image || rawData.Image || ""),
    title: rawData.title || rawData.Title || "",
    description: rawData.description || rawData.Description || "",
    badge: rawData.badge || rawData.Badge || t("common.sponsored", {}, "Sponsored"),
    cta: rawData.cta || rawData.CTA || t("common.learnMore", {}, "Learn More"),
  };

  if (!adData.link || !adData.image) {
    throw new Error("Invalid ad payload received");
  }

  slotEl.setAttribute("data-ad-id", adData.id);
  slotEl.setAttribute("data-impression-tracked", "false");

  const isTopAd = slotEl.getAttribute("data-position") === "main-top";
  const adLayout = slotEl.getAttribute("data-ad-layout") || "horizontal";
  const adDimensions =
    adLayout === "banner"
      ? { width: 136, height: 72 }
      : adLayout === "horizontal"
        ? { width: 144, height: 96 }
        : adLayout === "compact"
          ? { width: 84, height: 64 }
          : { width: 180, height: 180 };
  const adImage = createElement("img", {
    src: adData.image,
    alt: adData.title || "Advertisement",
    class: "ad-card-img",
    width: adDimensions.width,
    height: adDimensions.height,
    loading: isTopAd ? "eager" : "lazy",
    fetchPriority: isTopAd ? "high" : "auto",
  }) as HTMLImageElement;

  adImage.addEventListener("error", () => {
    if (adImage.src !== window.location.origin + LOCAL_AD_FALLBACK_IMAGE) {
      adImage.src = LOCAL_AD_FALLBACK_IMAGE;
    }
  });

  const children: HTMLElement[] = [
    createElement("div", { class: "ad-card-media" }, [
      adImage,
      createElement("span", { class: "ad-badge" }, [adData.badge]),
    ]),
    createElement("div", { class: "ad-card-content" }, [
      createElement("strong", { class: "ad-card-title" }, [adData.title]),
      ...(adData.description
        ? [createElement("p", { class: "ad-card-desc" }, [adData.description])]
        : []),
      createElement("div", { class: "ad-card-footer" }, [
        createElement("span", { class: "ad-card-cta" }, [adData.cta]),
      ]),
    ]),
  ];

  const anchor = createElement(
    "a",
    {
      href: adData.link,
      target: "_blank",
      rel: "noopener noreferrer",
      class: "ad-card-link",
    },
    children
  ) as HTMLAnchorElement;

  // Click Tracking Listener
  anchor.addEventListener("click", () => {
    if (adData.id) {
      trackClick(adData.id);
    }
  });

  // Replace only an existing rendered card. Refreshes preserve the reserved
  // slot size and do not insert a second ad or a page-changing skeleton.
  slotEl.querySelectorAll(".ad-card-link").forEach((oldCard) => oldCard.remove());
  slotEl.appendChild(anchor);

  if (impressionObserver && adData.id) {
    impressionObserver.observe(slotEl);
  }
}

// Primary IntersectionObserver for Lazy-Loading
const sharedAdObserver: IntersectionObserver | null =
  typeof window !== "undefined" && "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const slotEl = entry.target as HTMLElement;
            const config = adConfigs.get(slotEl);

            if (!config) {
              return;
            }

            if (entry.isIntersecting) {
              if (slotEl.getAttribute("data-ad-state") === "waiting") {
                triggerAdInitialization(slotEl, config);
              }
              if (config.refreshInterval && slotEl.getAttribute("data-ad-state") === "loaded") {
                startRefreshTimer(slotEl, config);
              }
            } else {
              stopRefreshTimer(slotEl);
            }
          });
        },
        { rootMargin: "200px" }
      )
    : null;

async function triggerAdInitialization(slotEl: HTMLElement, config: AdConfig): Promise<void> {
  const { adNetworkInit, fallbackNetworks = [], debug } = config;

  const previousState = slotEl.getAttribute("data-ad-state");
  if (previousState !== "loaded" && previousState !== "refreshing") {
    slotEl.setAttribute("data-ad-state", "loading");
  }

  const networksToTry: AdFetcher[] = [];
  if (typeof adNetworkInit === "function") {
    networksToTry.push(adNetworkInit);
  } else {
    networksToTry.push(defaultAdNetworkFetcher);
  }

  if (Array.isArray(fallbackNetworks)) {
    networksToTry.push(
      ...fallbackNetworks.filter((fn): fn is AdFetcher => typeof fn === "function")
    );
  }

  let initialized = false;

  for (let i = 0; i < networksToTry.length; i++) {
    const netFn = networksToTry[i];
    try {
      if (debug) {
        console.warn(`[Ad System] Trying provider ${i + 1} for ${slotEl.id}`);
      }
      await Promise.resolve(netFn(slotEl));

      slotEl.setAttribute("data-ad-state", "loaded");
      slotEl.setAttribute("data-ad-provider", `provider-${i + 1}`);
      initialized = true;

      if (config.refreshInterval) {
        startRefreshTimer(slotEl, config);
      }
      break;
    } catch (err) {
      console.error(`[Ad System] Network provider ${i + 1} failed for ${slotEl.id}:`, err);
    }
  }

  if (!initialized) {
    slotEl.setAttribute("data-ad-state", "failed");
    stopRefreshTimer(slotEl);
  }
}

function startRefreshTimer(slotEl: HTMLElement, config: AdConfig): void {
  stopRefreshTimer(slotEl);
  if (!config.refreshInterval) {
    return;
  }

  const interval = Math.max(config.refreshInterval, 10000);

  const timerId = setInterval(() => {
    if (document.hidden) {
      return;
    }

    if (config.debug) {
      console.warn(`[Ad System] Auto-refreshing slot: ${slotEl.id}`);
    }

    slotEl.setAttribute("data-ad-state", "refreshing");
    void triggerAdInitialization(slotEl, config);
  }, interval);

  adRefreshTimers.set(slotEl, timerId);
}

function stopRefreshTimer(slotEl: HTMLElement): void {
  if (adRefreshTimers.has(slotEl)) {
    clearInterval(adRefreshTimers.get(slotEl)!);
    adRefreshTimers.delete(slotEl);
  }
}

export function destroyAdSlot(slotEl: HTMLElement | null): void {
  if (!slotEl) {
    return;
  }
  stopRefreshTimer(slotEl);
  sharedAdObserver?.unobserve(slotEl);
  impressionObserver?.unobserve(slotEl);
  adConfigs.delete(slotEl);
}

export function advertEmbed(
  page?: string,
  position = "",
  options: AdEmbedOptions = {}
): HTMLElement {
  adCounter++;

  const resolvedPage = resolvePageContext(page);
  const {
    category = "",
    layout = "horizontal",
    classes = "",
    fallbackText = t("common.advertisement", {}, "Advertisement"),
    adNetworkInit = null,
    fallbackNetworks = [],
    refreshInterval = 0,
    height = "auto",
    debug = false,
  } = options;

  const slotId = `ad-slot-${resolvedPage}-${position || "default"}-${adCounter}`;
  const layoutDefaultHeights: Record<string, string | number> = {
    horizontal: 180,
    vertical: 240,
    banner: 96,
    compact: 90,
  };
  const resolvedHeight = height === "auto" ? (layoutDefaultHeights[layout] ?? 180) : height;
  const styleHeight = typeof resolvedHeight === "number" ? `${resolvedHeight}px` : resolvedHeight;

  const slotEl = createElement(
    "div",
    {
      id: slotId,
      class: `ad-slot ad-layout-${layout} ${classes}`.trim(),
      "data-page": resolvedPage,
      "data-position": position,
      "data-category": category,
      "data-ad-layout": layout,
      "data-ad-state": "waiting",
      style: { height: styleHeight, minHeight: styleHeight, contain: "layout paint" },
    },
    [
      createElement("div", { class: "ad-skeleton" }, [
        createElement("div", { class: "ad-skeleton-img" }),
        createElement("div", { class: "ad-skeleton-lines" }, [
          createElement("div", { class: "ad-skeleton-line short" }),
          createElement("div", { class: "ad-skeleton-line medium" }),
        ]),
      ]),
      createElement("span", { class: "ad-fallback-text" }, [fallbackText]),
    ]
  );

  const config: AdConfig = { adNetworkInit, fallbackNetworks, refreshInterval, debug };

  if (position === "main-top") {
    adConfigs.set(slotEl, config);
    void triggerAdInitialization(slotEl, config);
  } else if (sharedAdObserver) {
    adConfigs.set(slotEl, config);
    sharedAdObserver.observe(slotEl);
  } else {
    void triggerAdInitialization(slotEl, config);
  }

  return slotEl;
}

export function adspace(position = "", page?: string, options: AdEmbedOptions = {}): HTMLElement {
  const sanitizePos = position || "default";
  const resolvedPage = resolvePageContext(page);

  return createElement(
    "section",
    {
      class: `advert advert-${sanitizePos}`.trim(),
      "aria-label": t("common.advertisement", {}, "Advertisement"),
    },
    [advertEmbed(resolvedPage, position, options)]
  );
}
