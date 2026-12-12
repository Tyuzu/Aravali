import { getPrimaryFeature } from "../config/domainFeatures.js";
import { YoHome } from "../services/home/yohome.js";
import { Farms } from "./farm/farms.js";
import { Baitos } from "./baitos/baitos.js";
import { Events } from "./events/events.js";
import { Places } from "./places/places.js";
import { Posts } from "./posts/posts.js";
import { MeChats } from "./merechats/merechats.js";
import { Admin } from "./admin/admin.js";
import { Deliveries } from "./delivery/deliveries.js";
import { Storefront } from "./storefront/storefront.js";
import { Wallet } from "./wallet/wallet.js";
import { Music } from "./music/musiv.js";
import { MapGTA } from "./gtamap/mapgta.js";

/**
 * Renders the homepage for a domain-specific deployment.
 * The ordinary all-services deployment continues to use YoHome.
 */
export async function DomainHome(isLoggedIn: boolean, container: HTMLElement): Promise<void> {
  switch (getPrimaryFeature()) {
    case "farms":
      await Farms(isLoggedIn, container);
      return;
    case "baito":
      await Baitos(isLoggedIn, container);
      return;
    case "events":
      await Events(isLoggedIn, container);
      return;
    case "places":
      await Places(isLoggedIn, container);
      return;
    case "social":
      await Posts(isLoggedIn, container);
      return;
    case "chats":
      await MeChats(isLoggedIn, container);
      return;
    case "admin":
      await Admin(isLoggedIn, container);
      return;
    case "delivery":
      await Deliveries(isLoggedIn, container);
      return;
    case "storefront":
      await Storefront(isLoggedIn, container);
      return;
    case "pay":
      await Wallet(isLoggedIn, container);
      return;
    case "music":
      await Music(isLoggedIn, container);
      return;
    case "maps":
      await MapGTA(isLoggedIn, container);
      return;
    default:
      YoHome(isLoggedIn, container);
  }
}
