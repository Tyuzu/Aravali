import Button from "../../components/base/Button.js";
import { createElement } from "../../components/createElement.js";
import { fetchProductById, type ProductDetail } from "./api.js";
import Imagex from "../../components/base/Imagex.js";
import Notify from "../../components/ui/Notify.js";
import { addToCart, isValidCartQuantity } from "../cart/addToCart.js";
import { EntityType, PictureType, resolveImagePath } from "../../utils/imagePaths.js";
import { getState } from "../../state/state.js";
import { apiFetch } from "../../api/api.js";
import Modal from "../../components/ui/Modal.js";

function normalizeProductImage(item: ProductDetail): string {
  const raw = item.banner || item.photo || item.images;
  if (Array.isArray(raw)) {
    return raw[0] || "";
  }
  return typeof raw === "string" ? raw : "";
}

function formatPrice(value: number | string | undefined): string {
  const numeric = Number(value ?? 0);
  if (!Number.isFinite(numeric)) {
    return "0.00";
  }
  return numeric.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export async function displayProduct(
  isLoggedIn: boolean,
  productType: string,
  productId: string,
  contentContainer: HTMLElement
): Promise<void> {
  contentContainer.replaceChildren();

  const safeType = (productType || "product").trim() || "product";
  const safeId = (productId || "").trim();

  if (!safeId) {
    contentContainer.textContent = "Product not found.";
    return;
  }

  const wrapper = createElement("div", { class: "product-page" });
  contentContainer.appendChild(wrapper);

  try {
    const product = await fetchProductById(safeType, safeId);

    if (!product || !product.productid) {
      wrapper.replaceChildren(createElement("p", {}, ["Product not found."]));
      return;
    }

    const imageValue = normalizeProductImage(product);
    const image = Imagex({
      src: resolveImagePath(EntityType.PRODUCT, PictureType.THUMB, imageValue || "product"),
      alt: product.name || "Product image",
    });

    const priceValue = Number(product.price ?? 0);
    const discountValue = Number(product.discount ?? 0);
    const normalizedDiscount =
      Number.isFinite(discountValue) && discountValue > 100 ? discountValue / 100 : discountValue;
    const hasDiscount = Number.isFinite(normalizedDiscount) && normalizedDiscount > 0;
    const effectivePrice = hasDiscount
      ? Math.max(priceValue * (1 - normalizedDiscount / 100), 0)
      : priceValue;

    const title = createElement("h1", {}, [product.name || "Product"]);
    // Seller / vendor info
    const seller = product.seller
      ? createElement(
          "div",
          { class: "product-seller" },
          [
            createElement("strong", {}, [product.seller.name || "Vendor"]),
            product.seller.contact
              ? createElement("span", {}, [` • ${product.seller.contact}`])
              : null,
          ].filter(Boolean) as HTMLElement[]
        )
      : null;
    const meta = createElement(
      "div",
      { class: "product-meta" },
      [
        product.category ? createElement("span", {}, [product.category]) : null,
        product.unit ? createElement("span", {}, [`Unit: ${product.unit}`]) : null,
        product.quantity !== undefined
          ? createElement("span", {}, [`Stock: ${product.quantity}`])
          : null,
      ].filter(Boolean) as HTMLElement[]
    );

    const priceBlock = createElement("div", { class: "product-price" }, [
      hasDiscount
        ? createElement("div", {}, [
            createElement("span", { class: "current-price" }, [`₹${formatPrice(effectivePrice)}`]),
            createElement("span", { class: "original-price" }, [`₹${formatPrice(product.price)}`]),
            createElement("span", { class: "discount-badge" }, [
              `${Math.min(Math.max(normalizedDiscount, 0), 100).toFixed(0)}% OFF`,
            ]),
          ])
        : createElement("span", { class: "current-price" }, [`₹${formatPrice(product.price)}`]),
    ]);

    const description = createElement("p", { class: "product-description" }, [
      product.description || "No description available.",
    ]);

    // SKU, tags, rating
    const sku = product.sku
      ? createElement("div", { class: "product-sku" }, [`SKU: ${product.sku}`])
      : null;
    const tags =
      Array.isArray(product.tags) && product.tags.length
        ? createElement(
            "div",
            { class: "product-tags" },
            product.tags.map((t) => createElement("span", { class: "tag" }, [t]))
          )
        : null;
    const rating =
      product.rating !== undefined
        ? createElement("div", { class: "product-rating" }, [
            `⭐ ${Number(product.rating).toFixed(1)}`,
          ])
        : null;

    const quantityInput = createElement("input", {
      type: "number",
      min: "1",
      max: String(Math.max(Number(product.quantity ?? 1), 1)),
      value: "1",
      step: "1",
      class: "product-qty",
    }) as HTMLInputElement;

    const actions = createElement("div", { class: "product-actions" });

    const user = getState("user") as { userid?: string | number; id?: string | number } | null;
    const currentUserId = user?.userid ?? user?.id;
    const productOwnerId = (product as ProductDetail & { userid?: string | number }).userid;
    const isCreator =
      Boolean(isLoggedIn) &&
      currentUserId != null &&
      productOwnerId != null &&
      String(currentUserId) === String(productOwnerId);

    if (isCreator) {
      actions.appendChild(createElement("p", {}, ["This is your product."]));
      const couponButton = Button({
        title: "Add Coupon",
        classes: "primary-button",
        events: {
          click: () => {
            const form = createElement("form", { class: "item-coupon-form" }) as HTMLFormElement;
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
            const submitButton = createElement(
              "button",
              { type: "submit", class: "buttonx primary" },
              ["Create Coupon"]
            ) as HTMLButtonElement;

            form.append(
              codeInput,
              discountInput,
              expiryInput,
              createElement("label", {}, [activeInput, " Active"]),
              submitButton
            );

            let modalRef: ReturnType<typeof Modal> | null = null;
            form.addEventListener("submit", async (event: SubmitEvent) => {
              event.preventDefault();
              submitButton.disabled = true;

              try {
                await apiFetch(
                  `/farms/${encodeURIComponent(safeType === "tool" ? "tool" : "product")}/${encodeURIComponent(product.productid || safeId)}/coupon`,
                  "POST",
                  {
                    code: codeInput.value.trim(),
                    discount: Number(discountInput.value),
                    expiresAt: expiryInput.value ? new Date(expiryInput.value).toISOString() : "",
                    active: activeInput.checked,
                  }
                );
                Notify("Coupon created successfully.", { type: "success", dismissible: true });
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
              title: `Add Coupon - ${product.name || "Product"}`,
              content: form,
              size: "small",
              closeOnOverlayClick: true,
            });
          },
        },
      }) as HTMLElement;
      actions.appendChild(couponButton);
    } else if (isLoggedIn) {
      const addButton = Button({
        title: "Add to Cart",
        classes: "primary-button",
        events: {
          click: async () => {
            const rawQty = Number(quantityInput.value);
            if (!isValidCartQuantity(rawQty)) {
              Notify("Please enter a valid quantity.", { type: "warning" });
              return;
            }

            const success = await addToCart({
              itemId: product.productid || safeId,
              itemType: safeType,
              quantity: rawQty,
              isLoggedIn: true,
            });

            if (success) {
              Notify("Added to cart successfully.", { type: "success" });
            }
          },
        },
      }) as HTMLButtonElement;

      actions.appendChild(addButton);
    } else {
      actions.appendChild(createElement("p", {}, ["Please log in to add this item to your cart."]));
    }

    wrapper.replaceChildren(
      createElement("div", { class: "product-layout" }, [
        createElement("div", { class: "product-image-block" }, [image]),
        createElement("div", { class: "product-content" }, [
          title,
          seller,
          meta,
          priceBlock,
          rating,
          sku,
          tags,
          description,
          createElement("div", { class: "qty-row" }, [
            createElement("label", {}, ["Qty:"]),
            quantityInput,
          ]),
          actions,
          createElement("div", { class: "product-extra-actions" }, [
            Button({
              title: "Share",
              classes: "secondary-button",
              events: {
                click: () => {
                  navigator.clipboard?.writeText(window.location.href);
                  Notify("Product link copied to clipboard.");
                },
              },
            }) as HTMLElement,
            Button({
              title: "Wishlist",
              classes: "secondary-button",
              events: {
                click: () => {
                  Notify("Added to wishlist.");
                },
              },
            }) as HTMLElement,
          ]),
        ]),
      ])
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load product details.";
    wrapper.replaceChildren(createElement("p", { class: "error-message" }, [message]));
  }
}
