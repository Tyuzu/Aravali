import { createElement } from "../../components/createElement.js";
import { Button } from "../../components/base/Button.js";
import { formatCurrency, Paise, toPaise } from "./money.js";
import { v4 as uuidv4 } from "uuid";
import Notify from "../../components/ui/Notify.js";
import { cancelWalletTopup, getWalletBalance, topupWallet } from "./api.js";
import type { WalletBalanceResponse, WalletTopupResponse } from "./types.js";
import Modal from "../../components/ui/Modal.js";
import { STRIPE_PUB_KEY } from "./pubkey.js";

/* ───────────────────────────────────────── */
/* Types & Interfaces */
/* ───────────────────────────────────────── */

export interface WalletManagerInstance {
  element: HTMLElement;
  loadBalance: () => Promise<void>;
  destroy: () => void;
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
  ) => Promise<{ error?: unknown; paymentIntent?: { id: string; status?: string } }>;
}

/* ───────────────────────────────────────── */
/* Utility Functions */
/* ───────────────────────────────────────── */

let stripeTopupPromise: Promise<StripeInstance> | null = null;

function loadStripeTopup(): Promise<StripeInstance> {
  if (!STRIPE_PUB_KEY) return Promise.reject(new Error("Stripe publishable key is not configured"));
  if (stripeTopupPromise) return stripeTopupPromise;
  stripeTopupPromise = new Promise((resolve, reject) => {
    const stripeWindow = window as typeof window & { Stripe?: (key: string) => StripeInstance };
    if (stripeWindow.Stripe) return resolve(stripeWindow.Stripe(STRIPE_PUB_KEY));
    const script = document.createElement("script");
    script.src = "https://js.stripe.com/v3/";
    script.async = true;
    script.onload = () =>
      stripeWindow.Stripe
        ? resolve(stripeWindow.Stripe(STRIPE_PUB_KEY))
        : reject(new Error("Stripe failed to initialize"));
    script.onerror = () => reject(new Error("Failed to load Stripe.js"));
    document.head.appendChild(script);
  });
  return stripeTopupPromise;
}

function parseAmountToPaise(value: string): Paise {
  const amount = Number(value);
  if (Number.isNaN(amount) || amount <= 0) {
    return 0 as Paise;
  }
  return toPaise(amount);
}

/* ───────────────────────────────────────── */
/* Wallet Manager Component */
/* ───────────────────────────────────────── */

export function WalletManager(): WalletManagerInstance {
  let currentIdempotencyKey: string = uuidv4();

  const balanceEl = createElement("div", { id: "wallet-balance", class: "balance-display" }, [
    "Loading balance...",
  ]);

  const handleBalanceChange = () => {
    void loadBalance();
  };

  const globalWindow = window as Window & {
    __walletBalanceListenerRegistered?: boolean;
  };

  if (!globalWindow.__walletBalanceListenerRegistered) {
    globalWindow.addEventListener("wallet:balance-changed", handleBalanceChange);
    globalWindow.__walletBalanceListenerRegistered = true;
  }

  const amountInput = createElement("input", {
    type: "number",
    id: "topup-amount",
    placeholder: "Enter amount in INR",
    min: "50",
    step: "0.01",
  }) as HTMLInputElement;

  const methodSelect = createElement("select", { id: "topup-method" }, [
    createElement("option", { value: "card" }, ["Credit/Debit Card"]),
    createElement("option", { value: "upi" }, ["UPI Ecosystem"]),
  ]) as HTMLSelectElement;

  const topupBtn = Button({
    title: "Top Up Account",
    classes: "topup-btn btn-primary",
    events: {
      click: async () => {
        const amountPaise = parseAmountToPaise(amountInput.value);
        const method = methodSelect.value;

        if (amountPaise <= 0) {
          Notify("Please enter a valid top-up amount", { type: "warning" });
          return;
        }
        if (amountPaise < 5000) {
          Notify("Minimum top-up amount is ₹50.00", { type: "warning" });
          return;
        }

        topupBtn.disabled = true;
        try {
          const res = await topupWallet(amountPaise, method, currentIdempotencyKey);

          if (res?.success && res.clientSecret) {
            const stripe = await loadStripeTopup();
            let elementsInstance: StripeElementsInstance | null = null;
            let settled = false;

            const topupModal = Modal({
              title: "Complete Wallet Top-up",
              size: "small",
              content: () =>
                createElement("div", { id: "wallet-topup-checkout" }, [
                  createElement("div", { id: "wallet-topup-payment-element" }),
                  createElement("div", { id: "wallet-topup-message" }),
                ]),
              onOpen: () => {
                const mount = document.getElementById("wallet-topup-payment-element");
                const message = document.getElementById("wallet-topup-message") as HTMLElement;
                elementsInstance = stripe.elements({
                  clientSecret: res.clientSecret,
                  appearance: { theme: "stripe" },
                });
                elementsInstance
                  .create("payment", { layout: "tabs" })
                  .mount("#wallet-topup-payment-element");

                const confirmBtn = Button({
                  title: "Confirm Top-up",
                  classes: "btn-primary",
                  type: "button",
                  events: {
                    click: async () => {
                      confirmBtn.disabled = true;
                      try {
                        const { error, paymentIntent } = await stripe.confirmPayment({
                          elements: elementsInstance,
                          confirmParams: {
                            return_url: `${window.location.origin}/payment-confirm`,
                          },
                          redirect: "if_required",
                        });
                        if (error) throw error;
                        if (paymentIntent?.status === "succeeded") {
                          settled = true;
                          currentIdempotencyKey = uuidv4();
                          amountInput.value = "";
                          Notify("Top-up payment confirmed", { type: "success" });
                          window.dispatchEvent(new CustomEvent("wallet:balance-changed"));
                          topupModal.close();
                        } else {
                          message.textContent = "Payment is not yet completed.";
                        }
                      } catch (error: unknown) {
                        message.textContent =
                          error instanceof Error ? error.message : "Top-up confirmation failed";
                      } finally {
                        confirmBtn.disabled = false;
                      }
                    },
                  },
                }) as HTMLButtonElement;
                mount?.parentElement?.appendChild(confirmBtn);
              },
              onClose: () => {
                if (!settled) {
                  const transactionId = res.transaction_id;
                  if (transactionId) {
                    void cancelWalletTopup(transactionId)
                      .then((cancelRes) => {
                        if (cancelRes.status === "canceled") {
                          currentIdempotencyKey = uuidv4();
                          Notify("Top-up canceled. No funds were added.", { type: "success" });
                          document
                            .getElementById("wallet-transactions")
                            ?.dispatchEvent(new Event("wallet:transactions-changed"));
                        } else {
                          Notify(
                            cancelRes.message || "Payment is still processing; check its status shortly.",
                            { type: "warning" }
                          );
                        }
                      })
                      .catch((error: unknown) => {
                        console.error("Top-up cancellation error:", error);
                        Notify("Could not confirm top-up cancellation. Please check the transaction status.", {
                          type: "warning",
                        });
                      });
                  } else {
                    Notify("Top-up checkout closed before confirmation", { type: "warning" });
                  }
                }
                elementsInstance = null;
              },
            });
            void topupModal.closed;
          } else if (res?.success) {
            Notify(res.message || "Top-up initiated", { type: "success" });
          } else {
            Notify(res?.message || "Transaction declined by gateway", { type: "error" });
          }
        } catch (err: unknown) {
          console.error("Network error:", err);
          const message = err instanceof Error ? err.message : "Top-up request failed";
          Notify(message || "Top-up request failed", { type: "error", dismissible: true });
        } finally {
          topupBtn.disabled = false;
        }
      },
    },
  }) as HTMLButtonElement;

  async function loadBalance(): Promise<void> {
    try {
      const res = await getWalletBalance();
      if (res && res.balance !== undefined) {
        balanceEl.textContent = `Wallet Balance: ${formatCurrency(res.balance)}`;
      } else {
        balanceEl.textContent = "Balance unavailable";
      }
    } catch (err: unknown) {
      console.error("Balance fetch error:", err);
      balanceEl.textContent = "Sync failed";
    }
  }

  loadBalance();

  const destroy = (): void => {
    if (globalWindow.__walletBalanceListenerRegistered) {
      globalWindow.removeEventListener("wallet:balance-changed", handleBalanceChange);
      globalWindow.__walletBalanceListenerRegistered = false;
    }
  };

  return {
    element: createElement("div", { id: "wallet-manager", class: "wallet-card" }, [
      createElement("h3", { class: "wallet-section-title" }, ["Account Balance"]),
      balanceEl,
      createElement("div", { class: "wallet-form" }, [amountInput, methodSelect, topupBtn]),
    ]),
    loadBalance,
    destroy,
  };
}
