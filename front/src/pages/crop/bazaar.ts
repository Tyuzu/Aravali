import "../../../css/farmstyles/bazarBhav.css";
import { displayBazarBhav } from "../../services/crops/bazarbhav/bazaarBhav.js";

export async function BazaarBhav(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  displayBazarBhav(contentContainer);
}
