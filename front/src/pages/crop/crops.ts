import "../../../css/farmstyles/crop-card.css";
import "../../../css/farmstyles/crops.css";
import { displayCrops } from "../../services/crops/crop/crops.js";

export async function Crops(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  displayCrops(contentContainer);
}
