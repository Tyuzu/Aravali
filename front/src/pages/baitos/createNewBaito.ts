import { createBaito } from "../../services/baitos/create/createBaito.js";

export async function CreateBaito(
  isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();
  createBaito(isLoggedIn, contentContainer);
}
