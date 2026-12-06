import "../../../css/farmstyles/protools.css";
import { displayItems } from "../../services/products/displayItems.js";

export async function Products(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.innerHTML = "";
  await displayItems("product", contentContainer, isLoggedIn);
}
