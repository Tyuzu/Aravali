import { createElement } from "../../components/createElement.js";

export async function Shop(
  _isLoggedIn: boolean,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren(
    createElement("p", { class: "shop-placeholder" }, ["Shopping is coming soon."])
  );
}
