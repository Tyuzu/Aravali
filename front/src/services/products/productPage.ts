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
import { displayReviews } from "../reviews/displayReviews.js";
import ZoomBox from "../../components/ui/zoomBox/ZoomBox.js";
import { validateCoupon } from "../cart/cartAPI.js";
import { fetchFarmItems } from "./productsAPI.js";
import { navigate } from "../../routes/navigate.js";
import { fetchUserMeta } from "../../utils/usersMeta.js";

function normalizeProductImage(item: ProductDetail): string {
  return normalizeProductImages(item)[0] || "";
}

function normalizeProductImages(item: ProductDetail): string[] {
  const raw = item.images;
  const candidates = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? [raw]
      : [];
  const fallback = [item.banner, item.photo].filter(
    (value): value is string => typeof value === "string" && value.trim().length > 0
  );

  return [...new Set([...candidates, ...fallback].filter((value) => typeof value === "string" && value.trim().length > 0))];
}

function formatAvailabilityDate(value: unknown): string {
  if (typeof value !== "string" && !(value instanceof Date)) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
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

    const imageValues = normalizeProductImages(product);
    const resolvedImages = (imageValues.length ? imageValues : ["product"]).map((value) =>
      resolveImagePath(EntityType.PRODUCT, PictureType.THUMB, value)
    );

    const mainImage = Imagex({
      src: resolvedImages[0],
      alt: product.name || "Product image",
      loading: "eager",
      fetchPriority: "high",
      class: "product-gallery-main-image",
    });

    const galleryThumbnails = createElement("div", { class: "product-gallery-thumbnails" });
    resolvedImages.forEach((src, index) => {
      const thumb = Imagex({
        src,
        alt: `${product.name || "Product"} image ${index + 1}`,
        class: `product-gallery-thumb${index === 0 ? " is-active" : ""}`,
        loading: "lazy",
      });
      thumb.addEventListener("click", () => {
        galleryThumbnails.querySelectorAll(".product-gallery-thumb").forEach((item) => item.classList.remove("is-active"));
        thumb.classList.add("is-active");
        mainImage.src = src;
        mainImage.alt = thumb.alt;
      });
      galleryThumbnails.appendChild(thumb);
    });

    mainImage.addEventListener("click", () => {
      const activeIndex = resolvedImages.indexOf(mainImage.getAttribute("src") || "");
      ZoomBox(resolvedImages, Math.max(0, activeIndex));
    });
    mainImage.setAttribute("role", "button");
    mainImage.setAttribute("tabindex", "0");
    mainImage.setAttribute("aria-label", "Open product image zoom");
    mainImage.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const activeIndex = resolvedImages.indexOf(mainImage.getAttribute("src") || "");
        ZoomBox(resolvedImages, Math.max(0, activeIndex));
      }
    });

    const imageGallery = createElement("div", { class: "product-gallery" }, [
      mainImage,
      galleryThumbnails,
    ]);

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
    const sellerName = product.seller?.name || "Product seller";
    const sellerContact = product.seller?.contact;
    const seller = createElement("div", { class: "product-seller" }, [
      createElement("span", { class: "product-seller-label" }, ["Sold by"]),
      createElement("strong", { class: "product-seller-name" }, [sellerName]),
      sellerContact ? createElement("span", { class: "product-seller-contact" }, [sellerContact]) : null,
    ].filter(Boolean) as HTMLElement[]);

    if (product.userid) {
      void fetchUserMeta([String(product.userid)]).then((meta) => {
        const name = meta[String(product.userid)]?.name || meta[String(product.userid)]?.username;
        if (name) {
          seller.querySelector(".product-seller-name")!.textContent = name;
        }
      }).catch(() => undefined);
    }

    const stockQuantity = Number(product.quantity ?? 0);
    const stockState = !Number.isFinite(stockQuantity) || stockQuantity <= 0
      ? "Out of stock"
      : stockQuantity <= 5
        ? `Low stock — only ${Math.floor(stockQuantity)} left`
        : `In stock — ${Math.floor(stockQuantity)} available`;
    const stockBadge = createElement("div", {
      class: `product-stock ${stockQuantity <= 0 ? "is-out" : stockQuantity <= 5 ? "is-low" : "is-in"}`,
    }, [stockState]);

    const availableFrom = formatAvailabilityDate(product.availableFrom);
    const availableTo = formatAvailabilityDate(product.availableTo);
    if (availableFrom || availableTo) {
      stockBadge.appendChild(createElement("span", { class: "product-availability-date" }, [
        availableFrom && availableTo
          ? `Available ${availableFrom} – ${availableTo}`
          : availableFrom
            ? `Available from ${availableFrom}`
            : `Available until ${availableTo}`,
      ]));
    }

    const meta = createElement(
      "div",
      { class: "product-meta" },
      [
        product.category ? createElement("span", {}, [product.category]) : null,
        product.unit ? createElement("span", {}, [`Unit: ${product.unit}`]) : null,
      ].filter(Boolean) as HTMLElement[]
    );

    let couponDiscount = 0;

    const priceBlock = createElement("div", { class: "product-price" });
    const renderPrice = () => {
      const couponAdjustedPrice = Math.max(effectivePrice - couponDiscount, 0);
      priceBlock.replaceChildren();
      if (couponDiscount > 0) {
        priceBlock.append(
          createElement("div", {}, [
            createElement("span", { class: "current-price" }, [`₹${formatPrice(couponAdjustedPrice)}`]),
            createElement("span", { class: "original-price" }, [`₹${formatPrice(effectivePrice)}`]),
            createElement("span", { class: "discount-badge" }, ["COUPON APPLIED"]),
          ])
        );
      } else if (hasDiscount) {
        priceBlock.append(
          createElement("div", {}, [
            createElement("span", { class: "current-price" }, [`₹${formatPrice(effectivePrice)}`]),
            createElement("span", { class: "original-price" }, [`₹${formatPrice(product.price)}`]),
            createElement("span", { class: "discount-badge" }, [
              `${Math.min(Math.max(normalizedDiscount, 0), 100).toFixed(0)}% OFF`,
            ]),
          ])
        );
      } else {
        priceBlock.append(createElement("span", { class: "current-price" }, [`₹${formatPrice(product.price)}`]));
      }
    };
    renderPrice();

    const description = createElement("p", { class: "product-description" }, [
      product.description || "No description available.",
    ]);

    const variantFields: Array<{ label: string; values: string[] }> = [];
    const addVariantField = (label: string, value: unknown) => {
      if (typeof value !== "string") return;
      const values = value.split(",").map((item) => item.trim()).filter(Boolean);
      if (values.length) variantFields.push({ label, values });
    };
    addVariantField("Size", product.size);
    addVariantField("Color", product.color);
    addVariantField("Weight", product.weight);
    if (product.specs && typeof product.specs === "object") {
      Object.entries(product.specs).forEach(([label, value]) => addVariantField(label, value));
    }

    const variants = variantFields.length
      ? createElement("div", { class: "product-variants" }, variantFields.map(({ label, values }) =>
          createElement("div", { class: "product-variant" }, [
            createElement("label", {}, [label]),
            createElement("select", { class: "product-variant-select", "aria-label": `Choose ${label}` },
              values.map((value) => createElement("option", { value }, [value]))
            ),
          ])
        ))
      : null;

    const couponPanel = createElement("div", { class: "product-coupon" });
    const couponForm = createElement("form", { class: "product-coupon-form" }) as HTMLFormElement;
    const couponInput = createElement("input", {
      name: "coupon",
      placeholder: "Coupon code",
      autocomplete: "off",
    }) as HTMLInputElement;
    const couponButton = createElement("button", { type: "submit", class: "primary-button" }, ["Apply"]);
    const couponFeedback = createElement("p", { class: "product-coupon-feedback", "aria-live": "polite" });

    couponForm.append(couponInput, couponButton);
    couponPanel.append(createElement("strong", {}, ["Have a coupon?"]), couponForm, couponFeedback);

    couponForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const code = couponInput.value.trim();
      if (!code) {
        couponFeedback.textContent = "Enter a coupon code.";
        couponFeedback.className = "product-coupon-feedback is-error";
        return;
      }

      couponButton.setAttribute("disabled", "true");
      couponFeedback.textContent = "Checking coupon...";
      couponFeedback.className = "product-coupon-feedback";
      try {
        const result = await validateCoupon(code, effectivePrice, product.productid || safeId, safeType);
        if (!result.valid) {
          couponDiscount = 0;
          renderPrice();
          couponFeedback.textContent = result.message || "Coupon is invalid or expired.";
          couponFeedback.className = "product-coupon-feedback is-error";
          return;
        }

        couponDiscount = Math.max(0, Number(result.discount) || 0);
        renderPrice();
        couponFeedback.textContent = couponDiscount > 0
          ? `Coupon applied — ₹${formatPrice(couponDiscount)} discount`
          : result.message || "Coupon applied.";
        couponFeedback.className = "product-coupon-feedback is-success";
      } catch (error) {
        couponDiscount = 0;
        renderPrice();
        couponFeedback.textContent = error instanceof Error ? error.message : "Could not validate coupon.";
        couponFeedback.className = "product-coupon-feedback is-error";
      } finally {
        couponButton.removeAttribute("disabled");
      }
    });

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
      max: String(Math.max(stockQuantity, 1)),
      value: stockQuantity > 0 ? "1" : "0",
      step: "1",
      class: "product-qty",
    }) as HTMLInputElement;
    if (stockQuantity <= 0) quantityInput.disabled = true;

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
      if (stockQuantity <= 0) {
        actions.appendChild(createElement("p", { class: "product-unavailable" }, ["Currently unavailable."]));
      } else {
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
      }
    } else {
      actions.appendChild(createElement("p", {}, ["Please log in to add this item to your cart."]));
    }

    wrapper.replaceChildren(
      createElement("div", { class: "product-layout" }, [
        createElement("div", { class: "product-image-block" }, [imageGallery]),
        createElement("div", { class: "product-content" }, [
          title,
          seller,
          meta,
          priceBlock,
          stockBadge,
          rating,
          sku,
          tags,
          description,
          variants,
          couponPanel,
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
      ]),
      createElement("div", { class: "product-reviews" })
    );

    const relatedContainer = createElement("section", { class: "product-related" }, [
      createElement("h2", {}, ["Related products"]),
      createElement("p", { class: "product-related-status" }, ["Loading recommendations..."]),
    ]);
    wrapper.appendChild(relatedContainer);

    void fetchFarmItems(safeType === "tool" ? "tool" : "product", {
      category: product.category || "",
      limit: 8,
    }).then((response) => {
      const items = (response.items || []).filter((item) => item.productid !== (product.productid || safeId));
      const status = relatedContainer.querySelector(".product-related-status");
      status?.remove();
      if (items.length === 0) {
        relatedContainer.appendChild(createElement("p", { class: "product-related-empty" }, ["No related products found."]));
        return;
      }

      const grid = createElement("div", { class: "product-related-grid" });
      items.slice(0, 5).forEach((item) => {
        const imageValue = item.banner || (Array.isArray(item.images) ? item.images[0] : item.images);
        const cardImage = Imagex({
          src: resolveImagePath(EntityType.PRODUCT, PictureType.THUMB, imageValue || "product"),
          alt: item.name || "Product",
          loading: "lazy",
          class: "product-related-image",
        });
        const card = createElement("button", { class: "product-related-card", type: "button" }, [
          cardImage,
          createElement("strong", {}, [item.name || "Product"]),
          createElement("span", {}, [`₹${formatPrice(item.price)}`]),
        ]) as HTMLButtonElement;
        card.addEventListener("click", () => navigate(`/products/${encodeURIComponent(safeType)}/${encodeURIComponent(item.productid)}`));
        grid.appendChild(card);
      });
      relatedContainer.appendChild(grid);
    }).catch(() => {
      relatedContainer.querySelector(".product-related-status")?.remove();
      relatedContainer.appendChild(createElement("p", { class: "product-related-empty" }, ["Could not load related products."]));
    });

    const reviewsContainer = wrapper.querySelector(".product-reviews") as HTMLElement | null;
    if (reviewsContainer) {
      void displayReviews(
        reviewsContainer,
        isCreator,
        isLoggedIn,
        safeType,
        product.productid || safeId
      );
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load product details.";
    wrapper.replaceChildren(createElement("p", { class: "error-message" }, [message]));
  }
}
