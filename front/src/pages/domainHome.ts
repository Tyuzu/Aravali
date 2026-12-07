import { getPrimaryFeature } from "../config/domainFeatures.js";
import { YoHome } from "../services/home/yohome.js";
import { Farms } from "./farm/farms.js";
import { Baitos } from "./baitos/baitos.js";
import { Events } from "./events/events.js";
import { Places } from "./places/places.js";
import { Posts } from "./posts/posts.js";
import { MeChats } from "./merechats/merechats.js";
import { Admin } from "./admin/admin.js";

/**
 * Renders the homepage for a domain-specific deployment.
 * The ordinary all-services deployment continues to use YoHome.
 */
export async function DomainHome(
  isLoggedIn: boolean,
  container: HTMLElement
): Promise<void> {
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
    default:
      YoHome(isLoggedIn, container);
  }
}
