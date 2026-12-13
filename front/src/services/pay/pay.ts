import "../../../css/subpages/payoptions.css";
import Modal, { type ModalResult } from "../../components/ui/Modal.js";
import { createElement } from "../../components/createElement.js";
import { STRIPE_PUB_KEY } from "./pubkey.js";
import { Button } from "../../components/base/Button.js";
import {
  createPaymentIntent,
  recordPaymentSuccess,
  payWallet,
  payCashOnDelivery as submitCashOnDeliveryApi,
} from "./api.js";
import type {
  PaymentMethod,
  PaymentResult,
  PaymentRules,
  PaymentType,
  ShowPaymentModalParams,
  StripePaymentParams,
  ValidationResult,
} from "./types.js";

// Global ambient declaration for Stripe JS SDK
declare global {
  interface Window {
    Stripe?: (key: string) => StripeInstance;
  }
}

interface StripeElement {
  mount: (selector: string) => void;
  destroy?: () => void;
}
interface StripeElementsInstance {
  create: (type: string, options?: unknown) => StripeElement;
  getElement: (type: string) => StripeElement | null;
}
interface StripeInstance {
  elements: (options?: unknown) => StripeElementsInstance;
  confirmPayment: (
    options: unknown
  ) => Promise<{ error?: unknown; paymentIntent?: { id: string } }>;
}

/* ───────────────────────────────────────── */
/* Payment Contract Configs */
/* ───────────────────────────────────────── */

const FUNDABLE_ENTITIES: string[] = ["artist", "farmer", "creator", "donation", "funding"];

const PAYMENT_RULES: PaymentRules = {
  funding: {
    allowedEntities: FUNDABLE_ENTITIES,
    methods: ["card", "wallet"],
  },
  purchase: {
    allowedEntities: [
      "order",
      "cart",
      "menu",
      "booking",
      "product",
      "ticket",
      "merch",
      "crop",
      "service",
      "farm",
    ],
    // methods: ["card", "wallet", "cash_on_delivery"]
    methods: ["cash_on_delivery"],
  },
};

function validatePaymentConfig(paymentType: PaymentType, entityType: string): ValidationResult {
  if (!paymentType || !entityType) {
    return { valid: false, error: "Missing payment type or entity type" };
  }
  const rules = PAYMENT_RULES[paymentType];
  if (!rules) {
    return { valid: false, error: `Unknown payment type: ${paymentType}` };
  }
  if (!rules.allowedEntities.includes(entityType)) {
    return {
      valid: false,
      error: `Entity type "${entityType}" not supported for ${paymentType} payments`,
    };
  }
  return { valid: true };
}

/* ───────────────────────────────────────── */
/* Inline Internal Utility Fallbacks */
/* ───────────────────────────────────────── */

function createMessageElement(): HTMLElement {
  return createElement("div", {
    class: "payment-error-msg",
    style: "color: var(--error, red); margin-top: 8px;",
  });
}

function setMessage(element: HTMLElement | null, text: string): void {
  if (element) {
    element.textContent = text;
  }
}

// Placeholder fallbacks for alternate processing pipelines
async function payViaWallet(data: StripePaymentParams): Promise<PaymentResult> {
  const validation = validatePaymentConfig(data.paymentType ?? "purchase", data.entityType);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  try {
    const result = await payWallet({
      paymentType: data.paymentType ?? "purchase",
      entityType: data.entityType,
      entityId: data.entityId,
      method: "wallet",
    });

    if (result?.success) {
      return { success: true, method: "wallet" };
    }

    return { success: false, error: result?.message || "Wallet payment was declined." };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Wallet payment failed.";
    console.error("Wallet payment error:", error);
    return { success: false, error: message };
  }
}

async function processCashOnDelivery(data: StripePaymentParams): Promise<PaymentResult> {
  const validation = validatePaymentConfig(data.paymentType ?? "purchase", data.entityType);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  try {
    const result = await submitCashOnDeliveryApi({
      paymentType: data.paymentType ?? "purchase",
      entityType: data.entityType,
      entityId: data.entityId,
    });

    if (result?.success) {
      return {
        success: true,
        method: "cash_on_delivery",
        message: result.message || "Cash on delivery accepted.",
      };
    }

    return {
      success: false,
      error: result?.message || "Cash on delivery was unavailable.",
      message: result?.message || "Cash on delivery was unavailable.",
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Cash on delivery failed.";
    console.error("Cash on delivery error:", error);
    return { success: false, error: message, message };
  }
}

/* ───────────────────────────────────────── */
/* Stripe Engine Loader */
/* ───────────────────────────────────────── */

let stripePromise: Promise<StripeInstance> | null = null;

function loadStripeJs(key: string): Promise<StripeInstance> {
  if (!key) {
    return Promise.reject(new Error("Stripe publishable key is not configured"));
  }
  if (!stripePromise) {
    stripePromise = new Promise((resolve, reject) => {
      if (window.Stripe) {
        return resolve(window.Stripe(key));
      }
      const script = document.createElement("script");
      script.src = "https://js.stripe.com/v3/";
      script.async = true;
      script.onload = () =>
        window.Stripe ? resolve(window.Stripe(key)) : reject(new Error("Stripe failed to init"));
      script.onerror = () => reject(new Error("Failed to load Stripe script"));
      document.head.appendChild(script);
    });
  }
  return stripePromise;
}

/* ───────────────────────────────────────── */
/* Stripe Modern Unified Checkout Flow */
/* ───────────────────────────────────────── */

async function payViaStripe({
  paymentType = "purchase",
  entityType,
  entityId,
  amount,
  currency = "inr",
}: StripePaymentParams): Promise<PaymentResult> {
  const validation = validatePaymentConfig(paymentType, entityType);
  if (!validation.valid) {
    return { success: false, error: validation.error };
  }

  let paymentAmount = amount;
  if (paymentType === "funding") {
    if (paymentAmount === undefined) {
      const input = window.prompt("Enter funding amount (USD):", "10");
      if (input === null) {
        return { success: false, error: "Funding cancelled" };
      }
      const parsedAmount = Number(input);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return { success: false, error: "Enter a valid funding amount" };
      }
      paymentAmount = Math.round(parsedAmount * 100);
    }

    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      return { success: false, error: "Enter a valid funding amount" };
    }
  }

  let stripe: StripeInstance;
  let clientSecret = "";
  let elementsInstance: StripeElementsInstance | null = null;

  try {
    stripe = await loadStripeJs(STRIPE_PUB_KEY);
    const res = await createPaymentIntent({
      paymentType,
      entityType,
      entityId,
      amount: paymentAmount,
      currency,
    });
    if (!res?.clientSecret) {
      throw new Error("Missing client secret from gateway");
    }
    clientSecret = res.clientSecret;
  } catch (err: unknown) {
    console.error("Initialization error:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Failed to initialize secure checkout panel",
    };
  }

  let isSettled = false;
  let resolveResult: (value: PaymentResult) => void;
  const resultPromise = new Promise<PaymentResult>((r) => {
    resolveResult = r;
  });

  const safeResolve = (result: PaymentResult) => {
    if (!isSettled) {
      isSettled = true;
      resolveResult(result);
    }
  };

  const modal = Modal({
    title: paymentType === "funding" ? "Support Creator" : "Complete Secure Payment",
    size: "small",
    returnDataOnClose: false,
    content: () =>
      createElement("div", { id: "stripe-checkout-wrapper" }, [
        createElement("div", { id: "payment-element-mount" }),
        createElement("div", { class: "payment-message" }),
      ]),
    onOpen: async () => {
      const wrapper = document.getElementById("stripe-checkout-wrapper") as HTMLElement;
      const msgEl = wrapper.querySelector(".payment-message") as HTMLElement;

      try {
        elementsInstance = stripe.elements({ clientSecret, appearance: { theme: "stripe" } });
        const paymentElement = elementsInstance.create("payment", { layout: "tabs" });
        paymentElement.mount("#payment-element-mount");

        const payBtn = Button({
          title: "Confirm Payment",
          classes: "btn-primary",
          type: "button",
          events: {
            click: async () => {
              payBtn.disabled = true;
              msgEl.textContent = "Processing details safely...";

              try {
                const { error, paymentIntent } = await stripe.confirmPayment({
                  elements: elementsInstance,
                  confirmParams: { return_url: `${window.location.origin}/payment-confirm` },
                  redirect: "if_required",
                });

                if (error) {
                  throw error;
                }

                if (!paymentIntent) throw new Error("Missing confirmed payment intent");

                await recordPaymentSuccess({
                  paymentType,
                  entityType,
                  entityId,
                  paymentIntentId: paymentIntent.id,
                  amount: paymentAmount,
                });

                msgEl.textContent = "Payment Verified Successfully!";
                safeResolve({ success: true, paymentIntentId: paymentIntent.id, method: "card" });
                setTimeout(() => modal.close(), 500);
              } catch (err: unknown) {
                msgEl.textContent =
                  err instanceof Error ? err.message : "Payment transaction processing failed.";
                payBtn.disabled = false;
              }
            },
          },
        });

        wrapper.appendChild(payBtn);
      } catch (err: unknown) {
        msgEl.textContent = "Failed to load secure payment elements.";
        safeResolve({
          success: false,
          error: err instanceof Error ? err.message : "Failed to load secure payment elements.",
        });
      }
    },
    onClose: () => {
      if (elementsInstance) {
        try {
          const paymentElement = elementsInstance.getElement("payment");
          paymentElement?.destroy?.();
        } catch (_error) {
          // Element cleanup can fail after Stripe has already disposed it.
        }
        elementsInstance = null;
      }
      safeResolve({ success: false, error: "Window closed by customer" });
    },
  });

  return resultPromise;
}

/* ───────────────────────────────────────── */
/* Core Dispatch Master Coordinator Router  */
/* ───────────────────────────────────────── */

async function showPaymentModal({
  paymentType = "purchase",
  entityType,
  entityId,
  entityName,
  amount,
  currency = "inr",
}: ShowPaymentModalParams): Promise<PaymentResult> {
  const validation = validatePaymentConfig(paymentType, entityType);

  if (!validation.valid) {
    console.warn("Payment validation failed:", validation.error);
    return { success: false, error: validation.error };
  }

  const rules = PAYMENT_RULES[paymentType];
  let modalRef: ModalResult<PaymentResult> | null = null;
  const messageEl = createMessageElement();

  const paymentHandlers: Record<PaymentMethod, () => Promise<PaymentResult>> = {
    card: () => payViaStripe({ paymentType, entityType, entityId, amount, currency }),
    wallet: () => payViaWallet({ paymentType, entityType, entityId }),
    cash_on_delivery: () => processCashOnDelivery({ paymentType, entityType, entityId }),
  };

  const confirmBtn = Button({
    title: "Confirm Payment",
    classes: "buttonx",
    events: {
      click: async () => {
        const selectedInput = document.querySelector(
          "input[name=paymethod]:checked"
        ) as HTMLInputElement | null;
        const method = selectedInput?.value as PaymentMethod | undefined;

        if (!method) {
          setMessage(messageEl, "Select a payment method");
          return;
        }

        const handler = paymentHandlers[method];
        if (!handler) {
          setMessage(messageEl, "Unsupported payment method");
          return;
        }

        confirmBtn.disabled = true;
        const originalText = confirmBtn.textContent || "";
        confirmBtn.textContent = "Processing…";
        setMessage(messageEl, "");

        try {
          if (method === "card") {
            modalRef?.close({ success: false, redirectingToStripe: true });
            const result = await handler();
            if (!result.success && result.error) {
              setMessage(messageEl, result.error);
            }
            return;
          }

          const result = await handler();

          if (result?.success) {
            modalRef?.close({ success: true, method });
          } else {
            setMessage(messageEl, result?.error || "Payment failed");
          }
        } catch (err: unknown) {
          console.error("Payment processing error:", err);
          setMessage(
            messageEl,
            err instanceof Error ? err.message : "An unexpected error occurred"
          );
        } finally {
          confirmBtn.disabled = false;
          confirmBtn.textContent = originalText;
        }
      },
    },
  });

  modalRef = Modal({
    title: `Pay for ${entityName}`,
    content: createElement("div", { class: "payoptions" }, [
      ...rules.methods.map((method, index) =>
        createElement("label", { style: "display: block; margin-bottom: 8px; cursor: pointer;" }, [
          createElement("input", {
            type: "radio",
            name: "paymethod",
            value: method,
            checked: index === 0,
          }),
          ` ${method.replaceAll("_", " ").toUpperCase()}`,
        ])
      ),
      messageEl,
    ]),
    actions: () => confirmBtn,
    returnDataOnClose: true,
  });

  if (!modalRef?.closed) return { success: false };
  return (await modalRef.closed) ?? { success: false };
}

export { payViaStripe, showPaymentModal };
