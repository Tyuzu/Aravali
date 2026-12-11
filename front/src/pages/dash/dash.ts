import "../../../css/inistyles/dashpage.css";
import { displayDash } from "../../services/dashboards/dashboard.js";

export async function Dash(isLoggedIn: boolean, contentContainer: HTMLElement): Promise<void> {
  contentContainer.replaceChildren();
  await displayDash(contentContainer, isLoggedIn);
}
