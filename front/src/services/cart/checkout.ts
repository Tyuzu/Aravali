// src/ui/cart/checkoutPage.ts
import { createElement } from "../../components/createElement.js";
import Notify from "../../components/ui/Notify.js";
import { displayPayment } from "./payment.js";
import { getCart, validateCoupon as validateCartCoupon, createCheckoutSession } from "./cartAPI.js";
import { flattenCartItems, inferCartItemType, toRupees } from "./cart.normalizers.js";
import type { CheckoutPayload } from "./cartAPI.js";
import type { CartItem } from "./cart.types.js";
import { ApiError } from "../../api/api.js";

// --- INTERFACES & TYPES ---
export interface CheckoutItem extends Partial<CartItem> {
  itemId?: string | number;
  id?: string | number;
  price?: number;
  quantity?: number;
  category?: string;
  entityId?: string | number;
  entityType?: string;
  itemName?: string;
  discount?: number;
  [key: string]: unknown;
}

export interface AddressFormPayload {
  address: string;
  couponCode: string;
}

export interface SummaryProps {
  items: CheckoutItem[];
  address: string;
  couponCode: string;
  pricing?: CheckoutPricing;
}

interface CheckoutPricing {
  subtotal?: number;
  discount?: number;
  tax?: number;
  delivery?: number;
  total?: number;
}

export interface CheckoutHandlerProps {
  container: HTMLElement;
  button: HTMLButtonElement;
  items: CheckoutItem[];
  address: string;
  couponCode: string;
}

/* ────────────────────── Helpers ────────────────────── */

const formatPrice = (value: number): string => `₹${value.toFixed(2)}`;

const normalizeDiscountPercent = (value: number | string | undefined): number => {
  const numericValue = Number(value ?? 0);

  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    return 0;
  }

  // Backend cart discounts are stored as percentage basis points in some flows,
  // e.g. 600 means 6%, while older payloads may already send plain percentages.
  return numericValue > 100 ? numericValue / 100 : numericValue;
};

const calculateSubtotal = (items: CheckoutItem[] = []): number =>
  items.reduce((sum, item) => sum + toRupees(item.price) * (Number(item.quantity) || 0), 0);

async function validateCouponPreview({
  code,
  subtotal,
  items = [],
}: {
  code: string;
  subtotal: number;
  items?: CheckoutItem[];
}): Promise<{ valid: boolean | null; discount: number; message: string }> {
  if (!code?.trim()) {
    return { valid: null, discount: 0, message: "" };
  }

  try {
    const entityTypes = [
      ...new Set(
        items.map((item) => {
          const category = String(item.category || "")
            .trim()
            .toLowerCase();
          if (category.includes("crop") || category.includes("farm")) {
            return "crop";
          }
          if (
            category.includes("merch") ||
            category.includes("merchandise") ||
            category.includes("event")
          ) {
            return "merch";
          }
          if (
            category.includes("menu") ||
            category.includes("food") ||
            category.includes("place")
          ) {
            return "general";
          }
          return "product";
        })
      ),
    ];

    const entityIds = [
      ...new Set(items.map((item) => String(item.entityId || "general")).filter(Boolean)),
    ];
    const primaryEntityType = entityTypes[0] || "general";
    const primaryEntityId = entityIds[0] || "general";

    const response = await validateCartCoupon(
      code,
      subtotal,
      primaryEntityId,
      primaryEntityType,
      entityIds,
      entityTypes
    );
    if (response?.valid) {
      const discount = Math.max(0, Number(response.discount) || 0);
      return {
        valid: true,
        discount,
        message: response.message || `${formatPrice(discount)} discount applied`,
      };
    }

    return {
      valid: false,
      discount: 0,
      message: response?.message || "Invalid or expired coupon",
    };
  } catch (error) {
    console.warn("Coupon preview validation failed:", error);

    if (error instanceof ApiError) {
      const responseData = error.data as { valid?: boolean; message?: string } | undefined;
      if ([400, 404, 410].includes(error.status)) {
        return {
          valid: false,
          discount: 0,
          message: responseData?.message || "Coupon does not exist or is not applicable",
        };
      }
    }

    return {
      valid: null,
      discount: 0,
      message: "Coupon could not be verified; it will not be applied",
    };
  }
}

const CHECKOUT_ADDRESS_KEY = "aravali.checkout.deliveryAddress";

function getRememberedAddress(): string {
  try {
    return localStorage.getItem(CHECKOUT_ADDRESS_KEY)?.trim() || "";
  } catch {
    return "";
  }
}

function rememberAddress(address: string): void {
  try {
    if (address) {
      localStorage.setItem(CHECKOUT_ADDRESS_KEY, address);
    }
  } catch {
    // Storage can be unavailable in privacy modes; checkout should still work.
  }
}

/* ────────────────────── Address Form ────────────────────── */

function renderAddressForm(
  container: HTMLElement,
  { items, onSubmit }: { items: CheckoutItem[]; onSubmit: (data: AddressFormPayload) => void }
): void {
  const subtotal = calculateSubtotal(items);
  const form = createElement("form", { class: "address-form" }) as HTMLFormElement;

  const addressInput = createElement("textarea", {
    required: true,
    rows: "3",
    class: "address-input",
    value: getRememberedAddress(),
    placeholder: "Flat No, Street, City, State, ZIP",
  }) as HTMLTextAreaElement;

  const couponInput = createElement("input", {
    type: "text",
    class: "coupon-input",
    placeholder: "Enter coupon code (optional)",
  }) as HTMLInputElement;

  const feedback = createElement("div", { class: "coupon-feedback", "aria-live": "polite" });
  const submitBtn = createElement("button", { class: "primary-button", type: "submit" }, [
    "Proceed to Checkout",
  ]) as HTMLButtonElement;

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let requestId = 0;
  let isValidating = false;

  const couponState = { code: "", valid: null as boolean | null, discount: 0 };

  const executeValidation = async (code: string) => {
    const currentRequest = ++requestId;
    isValidating = true;
    submitBtn.disabled = true;
    feedback.replaceChildren("Validating…");

    try {
      const result = await validateCouponPreview({ code, subtotal, items });
      if (currentRequest !== requestId) {
        return;
      }

      couponState.valid = result.valid;
      couponState.discount = result.discount;

      if (result.valid !== true) {
        couponState.code = "";
      }

      feedback.replaceChildren(
        createElement("span", { style: `color:${result.valid ? "green" : "red"}` }, [
          result.message,
        ])
      );
    } finally {
      if (currentRequest === requestId) {
        isValidating = false;
        submitBtn.disabled = false;
      }
    }
  };

  couponInput.addEventListener("input", () => {
    const code = couponInput.value.trim();
    couponState.code = code;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    if (!code) {
      couponState.valid = null;
      couponState.discount = 0;
      isValidating = false;
      submitBtn.disabled = false;
      feedback.replaceChildren("");
      return;
    }

    debounceTimer = setTimeout(() => void executeValidation(code), 400);
  });

  addressInput.addEventListener("input", () => rememberAddress(addressInput.value.trim()));

  form.onsubmit = async (event: Event) => {
    event.preventDefault();

    if (isValidating) {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      await executeValidation(couponState.code);
    }

    if (couponState.code && couponState.valid === false) {
      couponState.code = "";
      Notify("Coupon is not applicable and will not be applied.", {
        type: "warning",
        duration: 3000,
      });
    }

    const address = addressInput.value.trim();
    rememberAddress(address);

    onSubmit({
      address,
      couponCode: couponState.valid === true ? couponState.code : "",
    });
  };

  form.append(
    createElement("h2", {}, ["Delivery Details"]),
    createElement("label", {}, ["Address", addressInput]),
    createElement("label", {}, ["Coupon", couponInput, feedback]),
    submitBtn
  );

  container.replaceChildren(form);

  // --- AUTO-FILL ADDRESS ---
  try {
    const rememberedAddress = getRememberedAddress();
    if (rememberedAddress) {
      addressInput.value = rememberedAddress;
    }
  } catch (error) {
    console.warn("Failed to retrieve remembered address:", error);
  }
}

/* ────────────────────── Summary View ────────────────────── */

function renderSummary(
  container: HTMLElement,
  { items, address, couponCode, pricing }: SummaryProps
): void {
  const subtotal = calculateSubtotal(items);
  const itemDiscountTotal = items.reduce((sum, item) => {
    const price = toRupees(item.price);
    const discountPercent = normalizeDiscountPercent(item.discount);
    return (
      sum +
      (discountPercent > 0 ? price * (discountPercent / 100) * (Number(item.quantity) || 0) : 0)
    );
  }, 0);

  const summary = createElement("section", { class: "checkout-summary" });
  const list = createElement(
    "ul",
    {},
    items.map((item) => {
      const price = toRupees(item.price);
      const lineTotal = price * (Number(item.quantity) || 0);
      return createElement("li", {}, [
        `${item.itemName || "Item"} – ${item.quantity} × ${formatPrice(price)} `,
        createElement("strong", {}, [`= ${formatPrice(lineTotal)}`]),
      ]);
    })
  );

  const displaySubtotal = pricing ? toRupees(pricing.subtotal) : subtotal;
  const displayDiscount = pricing ? toRupees(pricing.discount) : itemDiscountTotal;

  const totals = createElement("div", {}, [
    createElement("div", {}, [`Subtotal: ${formatPrice(displaySubtotal)}`]),
    ...(displayDiscount > 0
      ? [
          createElement("div", { style: "color:#e53935;font-weight:bold" }, [
            `Discount: −${formatPrice(displayDiscount)}`,
          ]),
        ]
      : []),
    ...(couponCode
      ? [
          createElement("div", { style: "color:#e53935;font-weight:bold" }, [
            `Coupon Code Applied: ${couponCode}`,
          ]),
        ]
      : []),
    ...(pricing
      ? [
          createElement("div", {}, [`Tax: ${formatPrice(toRupees(pricing.tax))}`]),
          createElement("div", {}, [`Delivery: ${formatPrice(toRupees(pricing.delivery))}`]),
          createElement("div", { style: "font-weight:bold; margin-top: 8px;" }, [
            `Estimated total: ${formatPrice(toRupees(pricing.total))}`,
          ]),
        ]
      : [
          createElement("div", { style: "font-weight:bold; margin-top: 8px;" }, [
            "Final total will be calculated securely at payment",
          ]),
        ]),
  ]);

  const button = createElement("button", { class: "primary-button" }, [
    "Proceed to Payment",
  ]) as HTMLButtonElement;
  button.onclick = (event) => {
    event.preventDefault();
    void handleCheckout({ container, button, items, address, couponCode });
  };

  summary.append(createElement("h2", {}, ["Checkout Summary"]), list, totals, button);
  container.replaceChildren(summary);
}

/* ────────────────────── Checkout Handler ────────────────────── */

async function handleCheckout({
  container,
  button,
  items,
  address,
  couponCode,
}: CheckoutHandlerProps): Promise<void> {
  if (button.disabled) {
    return;
  }
  button.disabled = true;
  button.textContent = "Processing…";

  try {
    const session = await createCheckoutSession({
      address,
      items: groupByCategory(items),
      coupon: couponCode || null,
    });

    displayPayment(container, { ...session, couponCode });
  } catch (error) {
    console.error("Checkout failed:", error);
    button.disabled = false;
    button.textContent = "Proceed to Payment";
    Notify(error instanceof Error ? error.message : "Checkout failed. Please try again.", {
      type: "error",
      duration: 4000,
    });
  }
}

function groupByCategory(
  items: CheckoutItem[] | Record<string, CheckoutItem[]> = []
): Record<string, Array<Partial<CartItem> & { itemId: string | number; quantity: number }>> {
  const grouped: Record<
    string,
    Array<Partial<CartItem> & { itemId: string | number; quantity: number }>
  > = {};

  for (const item of flattenCartItems(items) as CheckoutItem[]) {
    if (!item) {
      continue;
    }
    const category = item.category || "products";
    const itemId = item.itemId || item.id;
    if (!itemId) {
      continue;
    }

    if (!grouped[category]) {
      grouped[category] = [];
    }

    const existing = grouped[category].find(
      (i) =>
        String(i.itemId) === String(itemId) &&
        String(i.entityId ?? "") === String(item.entityId ?? "") &&
        String(i.itemType ?? "") === String(item.itemType ?? "")
    );
    if (existing) {
      existing.quantity += Number(item.quantity) || 0;
    } else {
      grouped[category].push({
        ...item,
        itemId,
        itemType: inferCartItemType(category, item.itemType),
        quantity: Number(item.quantity) || 0,
      });
    }
  }

  return grouped;
}

export async function displayCheckout(
  container: HTMLElement | null,
  passedItems: CheckoutItem[] | Record<string, CheckoutItem[]> | null = null
): Promise<void> {
  if (!container) {
    return;
  }

  container.replaceChildren(
    createElement("p", { class: "loading", role: "status" }, ["Loading Details..."])
  );

  try {
    const items = passedItems
      ? (flattenCartItems(passedItems) as CheckoutItem[])
      : (flattenCartItems(await getCart()) as CheckoutItem[]);

    if (!items.length) {
      container.replaceChildren(createElement("p", { class: "empty" }, ["Nothing to checkout"]));
      return;
    }

    const showSummary = async (data: AddressFormPayload): Promise<void> => {
      container.replaceChildren(
        createElement("p", { class: "loading", role: "status" }, ["Calculating checkout totals…"])
      );

      try {
        const pricing = await createCheckoutSession({
          address: data.address,
          items: groupByCategory(items),
          coupon: data.couponCode || null,
        });
        renderSummary(container, { items, ...data, pricing });
      } catch (error) {
        console.error("Failed to calculate checkout totals:", error);
        Notify(error instanceof Error ? error.message : "Could not calculate checkout totals.", {
          type: "error",
          duration: 4000,
        });
        renderAddressForm(container, { items, onSubmit: (retryData) => void showSummary(retryData) });
      }
    };

    renderAddressForm(container, { items, onSubmit: (data) => void showSummary(data) });
  } catch (error) {
    console.error("Failed to load checkout:", error);
    container.replaceChildren(
      createElement("div", { class: "error", role: "alert" }, ["Failed to load cart configuration"])
    );
  }
}

export {
  renderAddressForm,
  renderSummary,
  handleCheckout,
  calculateSubtotal,
  normalizeDiscountPercent,
  formatPrice,
};

export type {
  AddressFormPayload as CheckoutAddressFormPayload,
  SummaryProps as CheckoutSummaryProps,
  CheckoutHandlerProps as CheckoutHandlerOptions,
};

export default displayCheckout;
