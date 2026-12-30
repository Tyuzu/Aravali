import "../../../css/inistyles/baitos.css";
import { displayBaitos } from "../../services/baitos/DisplayBaitos.js";

export async function Baitos(isLoggedIn: boolean, contentContainer: HTMLElement): Promise<void> {
  contentContainer.replaceChildren();
  await displayBaitos(contentContainer, isLoggedIn);
}
