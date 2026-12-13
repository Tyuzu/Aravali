import { createElement } from "../../components/createElement.js";
import { renderCartCategory } from "./cartUtils.js";
import type { CartData, SectionTotals } from "./cart.types.js";
import { groupCartByCategory } from "./cart.normalizers.js";
import { cartStore } from "./cart.store.js";
import { displayCheckout } from "./checkout.js";
import Button from "../../components/base/Button.js";
import Notify from "../../components/ui/Notify.js";
import {
  renderEmptyState,
  renderErrorState,
  renderLoadingState,
} from "../../components/ui/PageState.js";

export interface CartPageOptions {
  mode?: "page" | "modal";
}

export async function displayCart(
  content: HTMLElement | null,
  isLoggedIn: boolean,
  options: CartPageOptions = {}
): Promise<void> {
  if (!content) {
    return;
  }

  const container = createElement("div", {
    class: options.mode === "modal" ? "cartpage cart-modal" : "cartpage",
  });
  content.replaceChildren(container);

  if (!isLoggedIn) {
    renderEmptyState(container, "Please log in to view your cart.");
    return;
  }

  renderLoadingState(container, "Loading cart…");

  let groupedRegistry: CartData;
  try {
    groupedRegistry = await cartStore.load();
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return;
    }
    console.error("Cart fetch failed:", error);
    renderErrorState(container, "Failed to load cart. Try again.");
    Notify("Failed to load cart", { type: "error", duration: 3000 });
    return;
  }

  const categories = Object.keys(groupedRegistry).filter(
    (category) => Array.isArray(groupedRegistry[category]) && groupedRegistry[category].length > 0
  );

  if (!categories.length) {
    renderEmptyState(container, "Your cart is empty.");
    return;
  }

  const backButton = createElement(
    "button",
    {
      type: "button",
      class: "back-button",
      events: {
        click: (event: Event) => {
          event.preventDefault();
          history.back();
        },
      },
    },
    ["← Back"]
  );

  container.replaceChildren(backButton, createElement("h2", {}, ["Your Cart"]));

  const sectionTotals: SectionTotals = {};
  const grandTotalText = createElement("h3", { class: "grand-total" });

  const toolsOnly =
    categories.length > 0 &&
    categories.every((category) => category.toLowerCase() === "irrigation");
  const checkoutAllBtn = Button({
    title: toolsOnly ? "Checkout Tools" : "Checkout All",
    id: "checkout-all-btn",
    events: {
      click: async () => {
        try {
          await cartStore.flushPendingUpdates();
          const activeItems = cartStore.getItems().filter((item) => item.quantity > 0);
          if (!activeItems.length) {
            Notify("There are no active items in your cart to checkout.", {
              type: "warning",
              duration: 3000,
            });
            return;
          }
          displayCheckout(container, activeItems);
        } catch (error) {
          console.error("Failed to flush cart updates:", error);
          Notify("Could not synchronize the cart. Please try again.", {
            type: "error",
            duration: 3000,
          });
        }
      },
    },
    classes: "buttonx primary",
  }) as HTMLButtonElement;

  categories.forEach((category) => {
    renderCartCategory({
      cart: groupedRegistry,
      category,
      sectionTotals,
      updateGrandTotal,
      displayCheckout,
      contentContainer: container,
    });
  });

  container.append(createElement("div", { class: "grand-box" }, [grandTotalText, checkoutAllBtn]));
  updateGrandTotal();

  function updateGrandTotal(): void {
    const total = Object.values(sectionTotals).reduce(
      (sum, value) => sum + (Number(value) || 0),
      0
    );
    grandTotalText.textContent = `Grand Total: ₹${total.toFixed(2)}`;
    const remainingCategories = Object.keys(sectionTotals).filter(
      (category) => (Number(sectionTotals[category]) || 0) > 0
    );
    const onlyToolsRemain =
      remainingCategories.length > 0 &&
      remainingCategories.every((category) => category.toLowerCase() === "irrigation");
    checkoutAllBtn.textContent = onlyToolsRemain ? "Checkout Tools" : "Checkout All";
    checkoutAllBtn.disabled = total <= 0;
  }
}

export { groupCartByCategory };
export default displayCart;
