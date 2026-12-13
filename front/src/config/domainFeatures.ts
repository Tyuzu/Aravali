// src/config/domainFeatures.ts

export type FeatureKey = string;

export interface DomainMetadata {
  title: string;
  description: string;
  theme?: string;
  logo?: string;
  favicon?: string;
}

export const DOMAIN_FEATURE_MAP: Record<string, FeatureKey[]> = {
  "farms.netlify.app": ["core", "farms", "chats"],
  "places.netlify.app": ["core", "places", "chats", "events", "baito"],
  "events.netlify.app": ["core", "events"],
  "baito.netlify.app": ["core", "baito", "chats", "places"],
  "chats.netlify.app": ["core", "chats"],
  "delivery.netlify.app": ["core", "delivery"],
  "pay.netlify.app": ["core", "pay"],
  "music.netlify.app": ["core", "music"],
  "maps.netlify.app": ["core", "maps"],
  "reporting.netlify.app": ["core", "admin"],
  "admin.netlify.app": ["core", "admin"],
  "social.netlify.app": ["core", "social", "chats"],
  "storefront.netlify.app": ["core", "storefront"],

  // Local development, staging, and main hub access
  localhost: ["ALL"],
  "127.0.0.1": ["ALL"],
  "indium.netlify.app": ["ALL"],
};

export const DOMAIN_METADATA: Record<string, DomainMetadata> = {
  "farms.netlify.app": {
    title: "FarmHub",
    description: "Discover local farms, fresh produce, and community crops.",
    theme: "theme-green",
    logo: "/logos/farm.svg",
    favicon: "/favicons/farm.ico",
  },
  "places.netlify.app": {
    title: "Places",
    description: "Explore local spots and community landmarks.",
    theme: "theme-emerald",
    logo: "/logos/places.svg",
    favicon: "/favicons/places.ico",
  },
  "events.netlify.app": {
    title: "EventPulse",
    description: "Find concerts, gatherings, and local experiences.",
    theme: "theme-purple",
    logo: "/logos/events.svg",
    favicon: "/favicons/events.ico",
  },
  "baito.netlify.app": {
    title: "BaitoJobs",
    description: "Part-time gigs, local hiring, and quick work.",
    theme: "theme-amber",
    logo: "/logos/baito.svg",
    favicon: "/favicons/baito.ico",
  },
  "chats.netlify.app": {
    title: "MereChat",
    description: "Connect and message directly with community members.",
    theme: "theme-blue",
    logo: "/logos/chats.svg",
    favicon: "/favicons/chats.ico",
  },
  "social.netlify.app": {
    title: "Community Posts",
    description: "Share updates, fan media, and community stories.",
    theme: "theme-pink",
    logo: "/logos/social.svg",
    favicon: "/favicons/social.ico",
  },
  "admin.netlify.app": {
    title: "System Admin",
    description: "Platform management and system controls.",
    theme: "theme-slate",
    logo: "/logos/admin.svg",
    favicon: "/favicons/admin.ico",
  },
  "delivery.netlify.app": {
    title: "Delivery",
    description: "Create, manage, and track deliveries.",
    theme: "theme-amber",
  },
  "pay.netlify.app": {
    title: "Pay",
    description: "Payments, wallet, cart, and orders.",
    theme: "theme-emerald",
  },
  "music.netlify.app": {
    title: "Music",
    description: "Discover and play music.",
    theme: "theme-purple",
  },
  "maps.netlify.app": {
    title: "GTA Map",
    description: "Explore the GTA-style interactive map.",
    theme: "theme-emerald",
  },
  "reporting.netlify.app": {
    title: "System Admin",
    description: "Platform management, moderation, reports, and appeals.",
    theme: "theme-slate",
    logo: "/logos/admin.svg",
    favicon: "/favicons/admin.ico",
  },
  "storefront.netlify.app": {
    title: "Storefront",
    description: "Browse and manage unified storefront products and tools.",
    theme: "theme-emerald",
    logo: "/logos/storefront.svg",
  },

  // Defaults for Local Development & Main Domain
  localhost: {
    title: "Dev Suite",
    description: "Local development suite with full access.",
    theme: "theme-default",
    logo: "/logos/main.svg",
    favicon: "/favicon.ico",
  },
  "127.0.0.1": {
    title: "Dev Suite",
    description: "Local development suite with full access.",
    theme: "theme-default",
    logo: "/logos/main.svg",
    favicon: "/favicon.ico",
  },
  "netlify.app": {
    title: "Main Network",
    description: "All-in-one community hub.",
    theme: "theme-default",
    logo: "/logos/main.svg",
    favicon: "/favicon.ico",
  },
};

export interface VariantNavItem {
  label: string;
  href: string;
  roles?: string[];
}

export const VARIANT_NAV_MAP: Record<FeatureKey, VariantNavItem[]> = {
  farms: [
    { label: "Overview", href: "/farms" },
    { label: "Grocery", href: "/grocery" },
    { label: "Products", href: "/products" },
    { label: "Tools", href: "/tools" },
    { label: "Crops", href: "/crops" },
    { label: "Recipes", href: "/recipes" },
    { label: "Market", href: "/bazarbhav" },
  ],
  baito: [
    { label: "Jobs", href: "/baitos" },
    { label: "Workers", href: "/hire" },
    { label: "Bookings", href: "/booking" },
    { label: "Employer Dash", href: "/baitos/dash/employer", roles: ["employer", "admin"] },
    {
      label: "Applicant Dash",
      href: "/baitos/dash/applicant",
      roles: ["worker", "applicant", "admin"],
    },
  ],
  events: [
    { label: "Events", href: "/events" },
    { label: "Artists", href: "/artists" },
    { label: "Vendors", href: "/vendors" },
  ],
  places: [
    { label: "Places", href: "/places" },
    { label: "Itineraries", href: "/itinerary" },
  ],
  social: [
    { label: "Posts", href: "/posts" },
    { label: "Hashtags", href: "/hashtags" },
    { label: "Search", href: "/search" },
  ],
  chats: [
    { label: "Chats", href: "/merechats" },
    { label: "New Chats", href: "/newchats" },
  ],
  delivery: [
    { label: "Deliveries", href: "/deliveries" },
    { label: "Available", href: "/deliveries/available" },
    { label: "Create", href: "/delivery/create", roles: ["driver", "delivery", "admin"] },
    { label: "Driver Dashboard", href: "/dash/driver", roles: ["driver", "admin"] },
  ],
  admin: [
    { label: "Dashboard", href: "/dash" },
    { label: "Admin", href: "/admin" },
    { label: "Reports", href: "/admin/reports" },
    { label: "Appeals", href: "/admin/appeals" },
    { label: "Coupons", href: "/admin/coupons" },
  ],
  storefront: [
    { label: "Storefront", href: "/storefront" },
    { label: "Cart", href: "/cart" },
    { label: "My Orders", href: "/my-orders" },
  ],
  pay: [
    { label: "Wallet", href: "/wallet" },
    { label: "Cart", href: "/cart" },
    { label: "My Orders", href: "/my-orders" },
  ],
  music: [{ label: "Music", href: "/music" }],
  maps: [{ label: "Map", href: "/maps" }],
};

export const DOMAIN_PRIMARY_FEATURE_MAP: Record<string, FeatureKey | null> = {
  "farms.netlify.app": "farms",
  "places.netlify.app": "places",
  "events.netlify.app": "events",
  "baito.netlify.app": "baito",
  "chats.netlify.app": "chats",
  "delivery.netlify.app": "delivery",
  "pay.netlify.app": "pay",
  "music.netlify.app": "music",
  "maps.netlify.app": "maps",
  "reporting.netlify.app": "admin",
  "social.netlify.app": "social",
  "admin.netlify.app": "admin",
  "storefront.netlify.app": "storefront",
  localhost: null,
  "127.0.0.1": null,
  "indium.netlify.app": null,
  "netlify.app": null,
};

/** Gets the feature override parameter from URL if present (`?feature=events`). */
function getUrlFeatureOverride(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  const urlParams = new URLSearchParams(window.location.search);
  const override = urlParams.get("feature");
  return override ? override.toLowerCase() : null;
}

function getBuildVariant(): string | null {
  const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env || {};
  const variant = String(env.VITE_APP_VARIANT || "")
    .trim()
    .toLowerCase();
  const supportedVariants = [
    "farms",
    "baitos",
    "events",
    "places",
    "social",
    "chat",
    "chats",
    "delivery",
    "admin",
    "storefront",
    "pay",
    "music",
    "maps",
  ];
  if (variant === "chat") return "chats";
  if (variant === "reporting") return "admin";
  return supportedVariants.includes(variant) ? variant : null;
}

/** Returns allowed features for the current hostname or URL override. */
export function getCurrentAllowedFeatures(): FeatureKey[] {
  const buildVariant = getBuildVariant();
  if (buildVariant) {
    const featureKey = buildVariant === "baitos" ? "baito" : buildVariant;
    return ["core", featureKey];
  }

  const featureOverride = getUrlFeatureOverride();
  if (featureOverride) {
    return ["core", featureOverride];
  }

  const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
  return DOMAIN_FEATURE_MAP[hostname] || ["ALL"];
}

/** Returns metadata object for current hostname or target URL override. */
export function getActiveDomainMetadata(): DomainMetadata {
  const buildVariant = getBuildVariant();
  if (buildVariant) {
    const metadataKey =
      buildVariant === "baitos" ? "baito.netlify.app" : `${buildVariant}.netlify.app`;
    return (
      DOMAIN_METADATA[metadataKey] || DOMAIN_METADATA[buildVariant] || DOMAIN_METADATA["localhost"]
    );
  }

  const featureOverride = getUrlFeatureOverride();
  if (featureOverride) {
    const direct = DOMAIN_METADATA[featureOverride];
    if (direct) {
      return direct;
    }
    const dotted = DOMAIN_METADATA[`${featureOverride}.netlify.app`];
    if (dotted) {
      return dotted;
    }
  }

  const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
  return (
    DOMAIN_METADATA[hostname] ||
    DOMAIN_METADATA["localhost"] || {
      title: "App Network",
      description: "Community platform",
      theme: "theme-default",
      logo: "/logos/main.svg",
      favicon: "/favicon.ico",
    }
  );
}

export function getVariantNavigation(feature: FeatureKey | null): VariantNavItem[] {
  if (!feature) {
    return [];
  }
  return VARIANT_NAV_MAP[feature] ? [...VARIANT_NAV_MAP[feature]] : [];
}

/** Returns the single service represented by this deployment, or null for the all-services hub. */
export function getPrimaryFeature(): FeatureKey | null {
  const buildVariant = getBuildVariant();
  if (buildVariant) {
    return buildVariant === "baitos" ? "baito" : buildVariant;
  }

  const featureOverride = getUrlFeatureOverride();
  if (featureOverride) {
    return ["core", "all"].includes(featureOverride) ? null : featureOverride;
  }

  const hostname = typeof window !== "undefined" ? window.location.hostname : "localhost";
  if (Object.prototype.hasOwnProperty.call(DOMAIN_PRIMARY_FEATURE_MAP, hostname)) {
    return DOMAIN_PRIMARY_FEATURE_MAP[hostname];
  }

  const allowedFeatures = DOMAIN_FEATURE_MAP[hostname];
  if (!allowedFeatures || allowedFeatures.includes("ALL") || allowedFeatures.length !== 1) {
    return null;
  }

  return allowedFeatures[0] === "core" ? null : allowedFeatures[0];
}
