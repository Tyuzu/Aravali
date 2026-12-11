import "../../../css/farmstyles/farms.css";
import { displayFarms } from "../../services/crops/farm/FarmsHome.js";
import type { RouteContext } from "../../routes/routerV2.js";

export async function Farms(
  isLoggedIn: boolean,
  contentContainer: HTMLElement,
  context?: RouteContext
): Promise<void> {
  contentContainer.replaceChildren();
  await displayFarms(contentContainer, isLoggedIn, context);
}
