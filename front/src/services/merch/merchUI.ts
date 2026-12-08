// merchPage.ts
import { apiFetch } from "../../api/api.js";
import MerchCard from "../../components/ui/MerchCard.js";
import { Button } from "../../components/base/Button.js";
import { createElement } from "../../components/createElement.js";
import Modal from "../../components/ui/Modal.js";
import Notify from "../../components/ui/Notify.js";
import { EntityType, PictureType, resolveImagePath } from "../../utils/imagePaths.js";
import { reportEntity } from "../reporting/reporting.js";
import { createFormGroup } from "../../components/form/createFormGroupEnhanced.js";
import { addToCart, isValidCartQuantity } from "../cart/addToCart.js";
import { getState } from "../../state/state.js";
import { addMerchandise, fetchMerchForEntity } from "./merchAPI.js";

// External declarations for unprovided helpers
declare function editMerchForm(
  entityType: string,
  merchId: string | number,
  eventId: string | number
): void;
declare function deleteMerch(
  entityType: string,
  merchId: string | number,
  eventId: string | number
): void;

export interface MerchItem {
  merchid: string | number;
  name: string;
  price: number;
  discount?: number;
  stock: number | string;
  merch_pic?: string;
  [key: string]: unknown;
}

export interface FormGroupField {
  label: string;
  type: string;
  id: string;
  placeholder?: string;
  required?: boolean;
  additionalProps?: Record<string, unknown>;
}

interface ModalInstance {
  close: () => void;
}

const MAX_CART_QUANTITY = 99;

function normalizeStock(value: unknown): number {
  const stock = Number(value);
  if (!Number.isFinite(stock) || stock <= 0) {
    return 0;
  }
  return Math.floor(stock);
}

function parseQuantity(value: unknown, maxStock: number): number | null {
  const quantity = Number(value);
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > maxStock ||
    !isValidCartQuantity(quantity)
  ) {
    return null;
  }
  return quantity;
}

function setButtonBusy(button: HTMLButtonElement | null, busy: boolean): void {
  if (button) {
    button.disabled = busy;
  }
}

function encodePathSegment(value: unknown): string {
  return encodeURIComponent(String(value ?? ""));
}

// ------------------------------------------------------------
// Add Merchandise Form
// ------------------------------------------------------------
function addMerchForm(entityType: string, eventId: string | number, merchList: HTMLElement): void {
  const form = createElement("form", {
    id: "add-merch-form",
    class: "create-section",
  }) as HTMLFormElement;

  const fields: FormGroupField[] = [
    {
      label: "Merchandise Name",
      type: "text",
      id: "merch-name",
      placeholder: "Merchandise Name",
      required: true,
    },
    { label: "Price", type: "number", id: "merch-price", placeholder: "Price", required: true },
    {
      label: "Discount (%)",
      type: "number",
      id: "merch-discount",
      placeholder: "e.g. 10",
      additionalProps: { min: 0, max: 100, step: "0.01" },
    },
    {
      label: "Stock Available",
      type: "number",
      id: "merch-stock",
      placeholder: "Stock Available",
      required: true,
    },
    {
      label: "Merch Image",
      type: "file",
      id: "merch-image",
      additionalProps: { accept: "image/*" },
    },
  ];

  fields.forEach((field) => {
    form.appendChild(createFormGroup(field));
  });

  const addBtn = createElement(
    "button",
    {
      type: "submit",
      class: "buttonx",
    },
    ["Add Merchandise"]
  ) as HTMLButtonElement;

  form.appendChild(addBtn);

  const modal = Modal({
    title: "Add Merchandise",
    content: form,
  }) as ModalInstance;

  let submitting = false;

  form.addEventListener("submit", async (event: SubmitEvent) => {
    event.preventDefault();
    if (submitting) {
      return;
    }

    submitting = true;
    addBtn.disabled = true;

    try {
      await addMerchandise(entityType, String(eventId), merchList);
      const refreshed = await fetchMerchForEntity(entityType, eventId);
      const merchItems = Array.isArray(refreshed?.data) ? refreshed.data : [];
      const merchContainer = merchList.parentElement;
      if (merchContainer) {
        await displayMerchandise(merchContainer, entityType, eventId, true, true, merchItems);
      }
      modal.close();
    } catch (error: unknown) {
      console.error("Failed to add merchandise:", error);
      Notify(error instanceof Error ? error.message : "Failed to add merchandise.", {
        type: "error",
        duration: 3000,
      });
    } finally {
      submitting = false;
      addBtn.disabled = false;
    }
  });
}

// ------------------------------------------------------------
// Display Merchandise List
// ------------------------------------------------------------
async function displayMerchandise(
  container: HTMLElement,
  entityType: string,
  eventId: string | number,
  isCreator: boolean,
  isLoggedIn: boolean,
  merchData: MerchItem[] = []
): Promise<void> {
  container.replaceChildren();

  const heading = createElement("h2", {}, ["Merchandise"]);
  const merchList = createElement("div", {
    class: "merchcon hvflex",
  });

  container.appendChild(heading);
  container.appendChild(merchList);

  // Creator controls
  if (isCreator) {
    container.prepend(
      Button({
        title: "Add Merchandise",
        id: "add-merch-btn",
        classes: "buttonx",
        events: {
          click: () => addMerchForm(entityType, eventId, merchList),
        },
      })
    );
  }

  // Empty state
  if (!Array.isArray(merchData) || merchData.length === 0) {
    merchList.appendChild(createElement("p", {}, ["No merchandise available."]));
    return;
  }

  // Render merchandise
  merchData.forEach((merch) => {
    const stock = normalizeStock(merch.stock);
    const card = MerchCard({
      name: merch.name,
      price: merch.price,
      discount: merch.discount || 0,
      image: resolveImagePath(EntityType.MERCH, PictureType.THUMB, merch.merch_pic),
      stock,
      isCreator,
      isLoggedIn,

      onAddToCart: async () => {
        if (!isLoggedIn || !getState("token")) {
          Notify("Please log in to add items to cart.", { type: "warning", duration: 3000 });
          return;
        }

        if (stock <= 0) {
          Notify("This merchandise is out of stock.", { type: "warning", duration: 3000 });
          return;
        }

        const maxQuantity = Math.min(stock, MAX_CART_QUANTITY);
        const quantityInput = createElement("input", {
          type: "number",
          min: "1",
          max: String(maxQuantity),
          step: "1",
          value: "1",
          inputmode: "numeric",
          "aria-label": "Merchandise quantity",
        }) as HTMLInputElement;

        const wrapper = createElement("div", { class: "modal-form-group" }, [
          createElement("label", {}, ["Quantity: ", quantityInput]),
          createElement("small", {}, [`Maximum: ${maxQuantity}`]),
        ]);

        let adding = false;
        const modal = Modal({
          title: `Add ${merch.name || "Merchandise"} to Cart`,
          content: wrapper,
          actions: () =>
            createElement("div", { class: "modal-actions" }, [
              Button({
                title: "Add to Cart",
                classes: "buttonx primary",
                events: {
                  click: async () => {
                    if (adding) {
                      return;
                    }

                    const quantity = parseQuantity(quantityInput.value, maxQuantity);
                    if (quantity === null) {
                      Notify(`Enter a valid quantity from 1-${maxQuantity}.`, {
                        type: "warning",
                        duration: 3000,
                      });
                      return;
                    }

                    adding = true;
                    const buttons =
                      wrapper.parentElement?.querySelectorAll<HTMLButtonElement>("button");
                    if (buttons?.length) {
                      setButtonBusy(buttons[0], true);
                    }

                    try {
                      const success = await addToCart({
                        itemId: merch.merchid,
                        itemType: "merch",
                        quantity,
                        isLoggedIn: Boolean(getState("token")),
                        onCartUpdated: (response: unknown) => {
                          console.debug("Merch cart updated:", response);
                        },
                      });

                      if (success) {
                        modal.close();
                      }
                    } catch (error) {
                      console.error("Failed to add merchandise to cart:", error);
                    } finally {
                      adding = false;
                      if (buttons?.length) {
                        setButtonBusy(buttons[0], false);
                      }
                    }
                  },
                },
              }),
              Button({
                title: "Cancel",
                classes: "buttonx",
                events: {
                  click: () => modal.close(),
                },
              }),
            ]),
        }) as ModalInstance;
      },

      onBuy: async () => {
        if (!isLoggedIn || !getState("token")) {
          Notify("Please log in to purchase merchandise.", { type: "warning", duration: 3000 });
          return;
        }

        if (stock <= 0) {
          Notify("This merchandise is out of stock.", { type: "warning", duration: 3000 });
          return;
        }

        const maxQuantity = Math.min(stock, MAX_CART_QUANTITY);
        const quantityInput = createElement("input", {
          type: "number",
          min: "1",
          max: String(maxQuantity),
          step: "1",
          value: "1",
          inputmode: "numeric",
        }) as HTMLInputElement;

        const wrapper = createElement("div", { class: "modal-form-group" }, [
          createElement("label", {}, ["Quantity: ", quantityInput]),
        ]);

        const modal = Modal({
          title: `Add ${merch.name || "Merchandise"} to Cart`,
          content: wrapper,
          actions: () =>
            createElement("div", { class: "modal-actions" }, [
              Button({
                title: "Add to Cart",
                classes: "buttonx primary",
                events: {
                  click: async () => {
                    const quantity = parseQuantity(quantityInput.value, maxQuantity);
                    if (quantity === null) {
                      Notify(`Enter a valid quantity from 1-${maxQuantity}.`, {
                        type: "warning",
                        duration: 3000,
                      });
                      return;
                    }

                    modal.close();

                    const success = await addToCart({
                      itemId: merch.merchid,
                      itemType: "merch",
                      quantity,
                      isLoggedIn: Boolean(getState("token")),
                    });

                    if (success) {
                      Notify("Added to cart successfully.", {
                        type: "success",
                        duration: 3000,
                      });
                    }
                  },
                },
              }),
              Button({
                title: "Cancel",
                classes: "buttonx",
                events: {
                  click: () => modal.close(),
                },
              }),
            ]),
        }) as ModalInstance;
      },

      onEdit: () => editMerchForm(entityType, merch.merchid, eventId),
      onDelete: () => deleteMerch(entityType, merch.merchid, eventId),
      onReport: () => reportEntity(String(merch.merchid), "merch", entityType, String(eventId)),

      onCoupon: (event: Event) => {
        event.stopPropagation();

        const form = createElement("form", { class: "merch-coupon-form" }) as HTMLFormElement;
        form.style.display = "grid";
        form.style.gap = "12px";

        const codeInput = createElement("input", {
          name: "code",
          placeholder: "Coupon code",
          required: "true",
        }) as HTMLInputElement;
        const discountInput = createElement("input", {
          name: "discount",
          type: "number",
          min: "1",
          max: "100",
          step: "0.01",
          placeholder: "Discount percentage",
          required: "true",
        }) as HTMLInputElement;
        const expiryInput = createElement("input", {
          name: "expiresAt",
          type: "datetime-local",
        }) as HTMLInputElement;
        const activeInput = createElement("input", {
          name: "active",
          type: "checkbox",
        }) as HTMLInputElement;
        activeInput.checked = true;
        const activeLabel = createElement("label", {}, [activeInput, " Active"]);
        const submitButton = createElement("button", { type: "submit", class: "buttonx primary" }, [
          "Create Coupon",
        ]) as HTMLButtonElement;
        form.append(codeInput, discountInput, expiryInput, activeLabel, submitButton);

        let modalRef: ReturnType<typeof Modal> | null = null;
        form.addEventListener("submit", async (submitEvent: SubmitEvent) => {
          submitEvent.preventDefault();
          submitButton.disabled = true;

          try {
            await apiFetch(
              `/merch/${encodeURIComponent(entityType)}/${encodeURIComponent(String(eventId))}/${encodeURIComponent(String(merch.merchid))}/coupon`,
              "POST",
              {
                code: codeInput.value.trim(),
                discount: Number(discountInput.value),
                expiresAt: expiryInput.value ? new Date(expiryInput.value).toISOString() : "",
                active: activeInput.checked,
              }
            );
            Notify(`Coupon created for ${merch.name || "merchandise"}.`, {
              type: "success",
              dismissible: true,
            });
            modalRef?.close();
          } catch (error: unknown) {
            Notify(error instanceof Error ? error.message : "Failed to create coupon", {
              type: "error",
              dismissible: true,
            });
            submitButton.disabled = false;
          }
        });

        modalRef = Modal({
          title: `Add Coupon - ${merch.name || "Merchandise"}`,
          content: form,
          size: "small",
          closeOnOverlayClick: true,
        });
      },
    });

    merchList.appendChild(card);
  });
}

export { setButtonBusy, addMerchForm, displayMerchandise };
