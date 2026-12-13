import Button from "../../components/base/Button.js";
import { createElement } from "../../components/createElement.js";
import Notify from "../../components/ui/Notify.js";
import type { CartData, CartItem, SectionTotals } from "./cart.types.js";
import { formatINR, getCartItemIdentity, toRupees } from "./cart.normalizers.js";
import { cartStore } from "./cart.store.js";

export type { CartData, CartItem, SectionTotals } from "./cart.types.js";

export interface RenderCartCategoryProps {
  cart?: CartData;
  category?: string;
  contentContainer: HTMLElement;
  sectionTotals?: SectionTotals;
  updateGrandTotal: () => void;
  displayCheckout: (container: HTMLElement, items: CartItem[]) => void;
}

const capitalize = (value = "") => (value ? value[0].toUpperCase() + value.slice(1) : "");

export function renderCartCategory({
  cart = {},
  category = "",
  contentContainer,
  sectionTotals = {},
  updateGrandTotal,
  displayCheckout,
}: RenderCartCategoryProps): void {
  let categoryItems = cart[category];
  if (!Array.isArray(categoryItems) || !categoryItems.length) {
    return;
  }

  const section = createElement("section", { class: "cart-category" });
  const cardsContainer = createElement("div", { class: "cart-cards" });
  const subtotalDisplay = createElement("p", { class: "cart-subtotal", "aria-live": "polite" });
  const heading = createElement("h3", {}, []);
  const header = createElement("div", { class: "cart-category-header" }, [heading]);

  const checkoutBtn = Button({
    title:
      category.toLowerCase() === "irrigation"
        ? "Checkout Tools"
        : `Checkout ${capitalize(category)}`,
    id: "checkoutbtn",
    events: {
      click: async (event: MouseEvent) => {
        event.preventDefault();
        checkoutBtn.disabled = true;
        try {
          await cartStore.flushPendingUpdates();
          if (categoryItems.length) {
            displayCheckout(contentContainer, [...categoryItems]);
          }
        } catch (error) {
          console.error("Failed to synchronize category:", error);
          Notify("Could not synchronize the cart", { type: "error", duration: 3000 });
          checkoutBtn.disabled = false;
        }
      },
    },
    classes: "buttonx primary",
  }) as HTMLButtonElement;

  section.append(header, cardsContainer, subtotalDisplay, checkoutBtn);
  contentContainer.append(section);
  render();

  function render(): void {
    if (!categoryItems.length) {
      section.remove();
      delete cart[category];
      sectionTotals[category] = 0;
      updateGrandTotal();
      return;
    }

    heading.textContent =
      category.toLowerCase() === "irrigation"
        ? `Tools (${categoryItems.length})`
        : `${capitalize(category)} (${categoryItems.length})`;
    checkoutBtn.textContent =
      category.toLowerCase() === "irrigation"
        ? "Checkout Tools"
        : `Checkout ${capitalize(category)}`;
    cardsContainer.replaceChildren(...categoryItems.map(createCard));

    const subtotal = categoryItems.reduce(
      (sum, item) => sum + toRupees(item.price) * (Number(item.quantity) || 1),
      0
    );
    sectionTotals[category] = subtotal;
    updateGrandTotal();
    subtotalDisplay.replaceChildren(
      createElement("strong", {}, ["Subtotal: "]),
      formatINR(subtotal)
    );
  }

  function createCard(item: CartItem): HTMLElement {
    const identity = getCartItemIdentity(item);
    const price = toRupees(item.price);
    const quantity = Number(item.quantity) || 1;

    return createElement("div", { class: "cart-card", "data-item-key": identity }, [
      createElement("div", { class: "cart-card-details" }, [
        createElement("p", {}, [`Item: ${item.itemName || "Item"}`]),
        ...(item.itemType ? [createElement("p", {}, [`Type: ${item.itemType}`])] : []),
        ...(item.entityName
          ? [createElement("p", {}, [`${item.entityType || "Entity"}: ${item.entityName}`])]
          : []),
      ]),
      createElement("div", { class: "quantity-line" }, [
        createElement("span", {}, ["Qty:"]),
        Button({
          title: "−",
          classes: "buttonx subtle",
          events: { click: () => changeQuantity(item, quantity - 1) },
        }),
        createElement("span", { class: "quantity-value", "aria-live": "polite" }, [
          String(quantity),
        ]),
        Button({
          title: "+",
          classes: "buttonx subtle",
          events: { click: () => changeQuantity(item, quantity + 1) },
        }),
      ]),
      createElement("div", { class: "cart-card-pricing" }, [
        createElement("p", {}, [`Unit Price: ${formatINR(price)}`]),
        createElement("p", {}, [`Subtotal: ${formatINR(price * quantity)}`]),
      ]),
      createElement("div", { class: "action-row" }, [
        Button({
          title: "✕ Remove",
          classes: "buttonx danger",
          events: {
            click: async (event: MouseEvent) => {
              const button = event.currentTarget as HTMLButtonElement;
              button.disabled = true;
              try {
                await cartStore.remove(item);
                Notify("Item removed from cart", { type: "success", duration: 2000 });
                render();
              } catch (error) {
                console.error("Failed to remove item:", error);
                button.disabled = false;
                Notify("Failed to remove item", { type: "error", duration: 3000 });
              }
            },
          },
        }),
        Button({
          title: "♡ Save for Later",
          classes: "buttonx secondary",
          events: {
            click: () =>
              Notify(`Saved "${item.itemName || "item"}" for later`, {
                type: "info",
                duration: 3000,
              }),
          },
        }),
      ]),
    ]);
  }

  function changeQuantity(item: CartItem, quantity: number): void {
    cartStore.setQuantity(item, quantity);
    render();
  }
}

export default renderCartCategory;
