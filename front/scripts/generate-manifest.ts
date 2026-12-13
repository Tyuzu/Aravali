// generate-manifest.mjs
import { writeFileSync, mkdirSync, existsSync } from "fs";
import path from "path";
import sharp from "sharp";

const domain = process.env.VITE_DOMAIN || "https://indium.netlify.app";
const publicDir = path.resolve("public");
const assetDir = path.join(publicDir, "assets");

const requestedVariant = String(process.argv[2] || "")
  .trim()
  .toLowerCase();
const buildVariant =
  requestedVariant === "chat"
    ? "chats"
    : requestedVariant === "reporting"
      ? "admin"
      : requestedVariant;
const outputDir = buildVariant
  ? path.resolve(process.argv[3] || `dist/${buildVariant}`)
  : publicDir;
const manifestPath = path.join(outputDir, "manifest.json");

if (!existsSync(publicDir)) mkdirSync(publicDir, { recursive: true });
if (!existsSync(assetDir)) mkdirSync(assetDir, { recursive: true });
if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

const sizeSet = [72, 96, 128, 192, 512];
const sourceCandidates = [
  path.resolve("assets", "icon-192.png"),
  path.resolve("assets", "logo.png"),
  path.resolve("public", "assets", "icon-192.png"),
  path.resolve("public", "assets", "logo.png"),
];
const sourceIcon = sourceCandidates.find((candidate) => existsSync(candidate));

if (sourceIcon) {
  for (const size of sizeSet) {
    await sharp(sourceIcon)
      .resize(size, size, { fit: "cover", position: "centre" })
      .png({ compressionLevel: 9, quality: 90 })
      .toFile(path.join(assetDir, `icon-${size}.png`));
  }
  console.log("✅ generated PWA icons from:", sourceIcon);
}

const icons = sizeSet
  .filter((size) => existsSync(path.join(assetDir, `icon-${size}.png`)))
  .map((size) => ({
    src: `/assets/icon-${size}.png`,
    sizes: `${size}x${size}`,
    type: "image/png",
    purpose: "any",
  }));

const variantMetadata: Record<
  string,
  {
    name: string;
    shortName: string;
    description: string;
    categories: string[];
    themeColor: string;
    shortcuts: Array<{ name: string; shortName: string; url: string }>;
  }
> = {
  main: {
    name: "Scav",
    shortName: "Scav",
    description: "Discover, buy, sell, and manage everyday experiences.",
    categories: ["shopping", "productivity", "lifestyle"],
    themeColor: "#222222",
    shortcuts: [
      { name: "Dashboard", shortName: "Dashboard", url: "/dashboard" },
      { name: "Profile", shortName: "Profile", url: "/profile" },
    ],
  },
  farms: {
    name: "FarmHub",
    shortName: "Farms",
    description: "Discover local farms, fresh produce, and community crops.",
    categories: ["shopping", "lifestyle", "food"],
    themeColor: "#2f7d32",
    shortcuts: [
      { name: "Browse Farms", shortName: "Farms", url: "/farms" },
      { name: "Crops", shortName: "Crops", url: "/crops" },
    ],
  },
  baitos: {
    name: "BaitoJobs",
    shortName: "Baitos",
    description: "Find part-time gigs, local hiring, and quick work.",
    categories: ["business", "productivity", "utilities"],
    themeColor: "#c77800",
    shortcuts: [
      { name: "Find Work", shortName: "Jobs", url: "/baitos" },
      { name: "My Dashboard", shortName: "Dashboard", url: "/baito/dashboard" },
    ],
  },
  events: {
    name: "EventPulse",
    shortName: "Events",
    description: "Find concerts, gatherings, festivals, and local experiences.",
    categories: ["entertainment", "lifestyle", "events"],
    themeColor: "#7c3aed",
    shortcuts: [
      { name: "Discover Events", shortName: "Events", url: "/events" },
      { name: "Tickets", shortName: "Tickets", url: "/event-tickets" },
    ],
  },
  places: {
    name: "Places",
    shortName: "Places",
    description: "Explore local spots, community landmarks, and nearby places.",
    categories: ["travel", "navigation", "lifestyle"],
    themeColor: "#047857",
    shortcuts: [
      { name: "Explore Places", shortName: "Places", url: "/places" },
      { name: "Map", shortName: "Map", url: "/maps" },
    ],
  },
  social: {
    name: "Community Posts",
    shortName: "Social",
    description: "Share updates, fan media, posts, and community stories.",
    categories: ["social", "entertainment", "lifestyle"],
    themeColor: "#db2777",
    shortcuts: [
      { name: "Feed", shortName: "Feed", url: "/posts" },
      { name: "Create Post", shortName: "Create", url: "/create-post" },
    ],
  },
  chats: {
    name: "MereChat",
    shortName: "Chats",
    description: "Connect and message directly with community members.",
    categories: ["social", "communication", "lifestyle"],
    themeColor: "#2563eb",
    shortcuts: [
      { name: "Messages", shortName: "Chats", url: "/chats" },
      { name: "Contacts", shortName: "Contacts", url: "/contacts" },
    ],
  },
  delivery: {
    name: "Delivery",
    shortName: "Delivery",
    description: "Create, manage, and track deliveries.",
    categories: ["business", "navigation", "productivity"],
    themeColor: "#c77800",
    shortcuts: [
      { name: "Track Delivery", shortName: "Track", url: "/deliveries/track" },
      { name: "Deliveries", shortName: "Deliveries", url: "/deliveries" },
    ],
  },
  admin: {
    name: "System Admin",
    shortName: "Admin",
    description: "Platform management, moderation, reports, appeals, and system controls.",
    categories: ["business", "productivity", "utilities"],
    themeColor: "#475569",
    shortcuts: [
      { name: "Dashboard", shortName: "Dashboard", url: "/admin" },
      { name: "Reports", shortName: "Reports", url: "/admin/reports" },
    ],
  },
  pay: {
    name: "Pay",
    shortName: "Pay",
    description: "Payments, wallet, cart, checkout, and orders.",
    categories: ["finance", "shopping", "productivity"],
    themeColor: "#047857",
    shortcuts: [
      { name: "Wallet", shortName: "Wallet", url: "/wallet" },
      { name: "Orders", shortName: "Orders", url: "/orders" },
    ],
  },
  music: {
    name: "Music",
    shortName: "Music",
    description: "Discover artists, listen, and manage music.",
    categories: ["music", "entertainment", "lifestyle"],
    themeColor: "#7c3aed",
    shortcuts: [
      { name: "Music", shortName: "Music", url: "/music" },
      { name: "Artists", shortName: "Artists", url: "/artists" },
    ],
  },
  maps: {
    name: "GTA Map",
    shortName: "Map",
    description: "Explore an interactive GTA-style community map.",
    categories: ["navigation", "games", "travel"],
    themeColor: "#047857",
    shortcuts: [
      { name: "Open Map", shortName: "Map", url: "/maps" },
      { name: "Places", shortName: "Places", url: "/places" },
    ],
  },
  storefront: {
    name: "Storefront",
    shortName: "Storefront",
    description: "Browse and manage unified storefront products and tools.",
    categories: ["shopping", "business", "lifestyle"],
    themeColor: "#047857",
    shortcuts: [
      { name: "My Storefront", shortName: "Storefront", url: "/storefront" },
      { name: "Browse", shortName: "Browse", url: "/storefront/u" },
    ],
  },
};

const metadata = variantMetadata[buildVariant] || variantMetadata.main;
const manifestHost = buildVariant
  ? `${buildVariant === "baitos" ? "baito" : buildVariant}.netlify.app`
  : new URL(domain).host;
const manifestDomain = `https://${manifestHost}`;

const manifest = {
  id: buildVariant ? `/${buildVariant}/` : "/",
  name: metadata.name,
  short_name: metadata.shortName,
  description: metadata.description,
  start_url: "/?source=homescreen",
  scope: "/",
  display: "standalone",
  display_override: ["standalone", "browser"],
  orientation: "portrait",
  lang: "en",
  theme_color: metadata.themeColor,
  background_color: "#ffffff",
  categories: metadata.categories,
  icons,
  shortcuts: metadata.shortcuts.map((shortcut) => ({
    name: shortcut.name,
    short_name: shortcut.shortName,
    url: shortcut.url,
    icons: icons.some((icon) => icon.sizes === "96x96")
      ? [{ src: "/assets/icon-96.png", sizes: "96x96", type: "image/png", purpose: "any" }]
      : [],
  })),
  related_applications: [{ platform: "webapp", url: `${manifestDomain}/manifest.json` }],
  prefer_related_applications: false,
  url_handlers: [{ origin: manifestDomain }],
};

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
console.log(`✅ ${buildVariant || "main"} manifest generated at:`, manifestPath);
