import "../../../css/layout/sticky.css";
import {
  createVariantSticky,
  type StickyActionFactory,
  type StickyExtraOptions,
} from "./sticky/base.js";
import { mainActions } from "./sticky/main.js";
import { farmsActions } from "./sticky/farms.js";
import { baitosActions } from "./sticky/baitos.js";
import { eventsActions } from "./sticky/events.js";
import { placesActions } from "./sticky/places.js";
import { socialActions } from "./sticky/social.js";
import { chatsActions } from "./sticky/chats.js";
import { deliveryActions } from "./sticky/delivery.js";
import { adminActions } from "./sticky/admin.js";
import { storefrontActions } from "./sticky/storefront.js";
import { payActions } from "./sticky/pay.js";
import { musicActions } from "./sticky/music.js";
import { mapsActions } from "./sticky/maps.js";

const VARIANT_ACTIONS: Record<string, StickyActionFactory> = {
  main: mainActions,
  farms: farmsActions,
  baitos: baitosActions,
  events: eventsActions,
  places: placesActions,
  social: socialActions,
  chat: chatsActions,
  chats: chatsActions,
  delivery: deliveryActions,
  admin: adminActions,
  reporting: adminActions,
  storefront: storefrontActions,
  pay: payActions,
  music: musicActions,
  maps: mapsActions,
};

export function getStickyVariant(): string {
  const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env || {};
  const configured = String(env.VITE_APP_VARIANT || "")
    .trim()
    .toLowerCase();
  if (configured === "chat") return "chats";
  if (configured === "reporting") return "admin";
  if (configured && VARIANT_ACTIONS[configured]) return configured;

  const urlVariant = new URLSearchParams(window.location.search)
    .get("feature")
    ?.trim()
    .toLowerCase();
  if (urlVariant && VARIANT_ACTIONS[urlVariant]) return urlVariant;

  return "main";
}

export function Sticky(divs: StickyExtraOptions = {}): HTMLDivElement {
  const variant = getStickyVariant();
  return createVariantSticky(variant, VARIANT_ACTIONS[variant] || mainActions, divs);
}

export { Sticky as sticky };
