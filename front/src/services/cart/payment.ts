import { createElement } from "../../components/createElement.js";
import { showPaymentModal } from "../pay/pay.js";
import Notify from "../../components/ui/Notify.js";
import Button from "../../components/base/Button.js";
import { printInvoice, type InvoiceOrder } from "./invoice.js";
import { createCartOrder, clearCart } from "./cartAPI.js";
import { getState, setState } from "../../state/state.js";
import { navigate } from "../../routes/navigate.js";
import { fetchMyProfile } from "../profile/profileAPI.js";
import type { CartApiResponse } from "./cart.types.js";
import { inferCartItemType } from "./cart.normalizers.js";

// --- INTERFACES & TYPES ---
interface OrderItem {
  itemId?: string | number;
  quantity?: number;
  category?: string;
  entityId?: string | number;
  entityType?: string;
  price?: number;
  itemName?: string;
  name?: string;
  [key: string]: unknown;
}

interface SessionData {
  items?: OrderItem[] | Record<string, OrderItem[]>;
  category?: string;
  address?: string;
  couponCode?: string;
  [key: string]: unknown;
}

interface OrderPayload {
  address?: string;
  items: Record<string, OrderItem[]>;
  coupon?: string | null;
}

interface OrderData {
  orderid?: string | number;
  orderId?: string | number;
  OrderID?: string | number;
  subtotal?: number;
  discount?: number;
  tax?: number;
  delivery?: number;
  total?: number;
  totalAmount?: number;
  metadata?: Record<string, unknown>; // FIXED: Allow carrying metadata
  items?: OrderItem[] | Record<string, OrderItem[]>;
}

/* ────────────────────── Helpers ────────────────────── */

const formatINR = (value: number): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
  }).format(value);

const toRupees = (paise?: number): number => (paise || 0) / 100;

const flattenItems = (items: OrderItem[] | Record<string, OrderItem[]> = []): OrderItem[] =>
  Array.isArray(items) ? items : Object.values(items || {}).flat();

function groupByCategory(items: OrderItem[] = []): Record<string, OrderItem[]> {
  return items.reduce((acc: Record<string, OrderItem[]>, item) => {
    const key = item.category;

    if (!key) {
      console.error("Missing category on item:", item);
      return acc;
    }

    if (!acc[key]) {
      acc[key] = [];
    }

    acc[key].push({
      itemId: item.itemId,
      quantity: item.quantity,
      category: item.category,
      itemType: inferCartItemType(item.category, item.itemType),
      entityId: item.entityId,
      entityType: item.entityType,
    });

    return acc;
  }, {});
}

/* ────────────────────── Renderers ────────────────────── */

function renderItems(items: OrderItem[] | Record<string, OrderItem[]>): HTMLElement {
  const list = createElement("ul", {});

  flattenItems(items).forEach((item) => {
    const price = toRupees(item.price);
    // FIXED: Calculate total in integer paise first to prevent floating point variations
    const total = toRupees((item.price || 0) * (item.quantity || 0));
    const name = item.itemName || item.name || "Item";

    list.append(
      createElement("li", {}, [
        `${name} – ${item.quantity} × ${formatINR(price)} = `,
        createElement("strong", {}, [formatINR(total)]),
      ])
    );
  });

  return list;
}

function renderTotalsFromBackend(order: OrderData): HTMLElement {
  const subtotal = toRupees(order.subtotal || 0);
  const discount = toRupees(order.discount || 0);
  const tax = toRupees(order.tax || 0);
  const delivery = toRupees(order.delivery || 0);
  const total = toRupees(order.total || 0);

  return createElement("div", { class: "payment-totals" }, [
    createElement("div", {}, [`Subtotal: ${formatINR(subtotal)}`]),

    ...(discount > 0
      ? [createElement("div", { class: "discount-line" }, [`Discount: −${formatINR(discount)}`])]
      : []),

    createElement("div", {}, [`Tax: ${formatINR(tax)}`]),
    createElement("div", {}, [`Delivery: ${formatINR(delivery)}`]),
    createElement("div", { class: "total-line" }, [`Total: ${formatINR(total)}`]),
  ]);
}

/* ────────────────────── API ────────────────────── */

async function ensureProfileReadyForInvoice(): Promise<boolean> {
  let profile = (getState("userProfile") || {}) as Record<string, unknown>;

  const hasName = !!String(profile?.name || profile?.fullName || "").trim();
  const hasPhone = !!String(
    profile?.phone_number || profile?.phone || profile?.mobile || ""
  ).trim();

  if (!hasName || !hasPhone) {
    try {
      const freshProfile = await fetchMyProfile();
      if (freshProfile) {
        profile = freshProfile as Record<string, unknown>;
        setState({ userProfile: profile }, { persist: true });
      }
    } catch (error: unknown) {
      console.warn("Failed to refresh profile before invoice print:", error);
    }
  }

  const finalName = String(profile?.name || profile?.fullName || "").trim();
  const finalPhone = String(
    profile?.phone_number || profile?.phone || profile?.mobile || ""
  ).trim();

  return Boolean(finalName && finalPhone);
}

async function createOrder({
  items,
  address,
  couponCode,
}: {
  items: OrderItem[];
  address?: string;
  couponCode?: string;
}): Promise<OrderData & { orderid: string | number; total: number }> {
  const payload: OrderPayload = {
    address,
    items: groupByCategory(items),
    coupon: couponCode || null,
  };

  const res = (await createCartOrder(payload)) as CartApiResponse & {
    farmOrders?: OrderData[];
    order?: OrderData;
    orders?: OrderData[];
  };

  if (!res?.success) {
    throw new Error(res?.message || "Order creation failed");
  }

  const splitOrders = [
    ...(Array.isArray(res.farmOrders) ? res.farmOrders : []),
    ...(Array.isArray(res.orders) ? res.orders : []),
    ...(res.order ? [res.order] : []),
  ];

  const uniqueOrders = splitOrders.filter((order, index, all) => {
    const id = order.orderid || order.orderId || order.OrderID;
    return (
      id &&
      all.findIndex(
        (candidate) => (candidate.orderid || candidate.orderId || candidate.OrderID) === id
      ) === index
    );
  });

  const primaryOrder = uniqueOrders[0];
  const orderId = primaryOrder?.orderid || primaryOrder?.orderId || primaryOrder?.OrderID;

  if (!orderId) {
    console.error("Invalid order response:", res);
    throw new Error("Missing order ID");
  }

  const groupedItems: Record<string, OrderItem[]> = {};
  let subtotal = 0;
  let discount = 0;
  let tax = 0;
  let delivery = 0;
  let total = 0;

  uniqueOrders.forEach((order) => {
    subtotal += Number(order.subtotal) || 0;
    discount += Number(order.discount) || 0;
    tax += Number(order.tax) || 0;
    delivery += Number(order.delivery) || 0;
    total += Number(order.total) || Number(order.totalAmount) || 0;

    const orderItems = flattenItems(order.items);
    orderItems.forEach((item) => {
      const category = item.category || "products";
      if (!groupedItems[category]) groupedItems[category] = [];
      groupedItems[category].push(item);
    });
  });

  const fallbackItems = flattenItems(items);
  const aggregatedItems = Object.values(groupedItems).flat();

  return {
    ...primaryOrder,
    orderid: orderId,
    items: aggregatedItems.length > 0 ? aggregatedItems : fallbackItems,
    subtotal,
    discount,
    tax,
    delivery,
    total,
  };
}

async function processPayment(orderId: string | number, total: number): Promise<unknown> {
  // FIXED: Propagate error rejections up so the main catch block knows why it failed
  return await showPaymentModal({
    paymentType: "purchase",
    entityType: "order",
    entityId: orderId,
    entityName: "Order",
    amount: Math.round(total * 100),
    currency: "inr",
  });
}

/* ────────────────────── Main Entry ────────────────────── */

export function displayPayment(container: HTMLElement, sessionData: SessionData = {}): void {
  container.replaceChildren(createElement("h2", {}, ["Order Summary"]));

  let items = flattenItems(sessionData.items);
  let createdOrder: (OrderData & { orderid: string | number; total: number }) | null = null; // FIXED: State variable to track an already created order tracking reference

  if (sessionData.category) {
    items = items.filter((item) => item.category === sessionData.category);
  }

  container.append(
    createElement("h3", {}, ["Delivery Address"]),
    createElement("p", {}, [sessionData.address || "N/A"]),
    createElement("h3", {}, ["Items"]),
    renderItems(items)
  );

  const totalsContainer = createElement("div", {});
  container.append(totalsContainer);

  const confirmBtn = Button({
    title: "Pay & Place Order",
    id: "confirm-order-btn",
    events: { click: () => handleConfirm() },
    classes: "primary-button",
  });

  container.append(confirmBtn);

  async function handleConfirm() {
    if (confirmBtn.hasAttribute("disabled") || (confirmBtn as HTMLButtonElement).disabled) {
      return;
    }

    (confirmBtn as HTMLButtonElement).disabled = true;
    confirmBtn.textContent = "Processing…";

    try {
      // FIXED: If payment failed previously, don't hit the createOrder endpoint again. Reuse the created one.
      if (!createdOrder) {
        createdOrder = await createOrder({
          items,
          address: sessionData.address,
          couponCode: sessionData.couponCode,
        });
      }

      totalsContainer.replaceChildren(renderTotalsFromBackend(createdOrder));

      if ((createdOrder.discount || 0) > 0) {
        Notify(`Discount applied: ${formatINR(toRupees(createdOrder.discount))}`, {
          type: "success",
          duration: 2000,
        });
      }

      const paymentResult = await processPayment(
        createdOrder.orderid,
        toRupees(createdOrder.total)
      );

      if (!paymentResult) {
        throw new Error("Payment window closed or cancelled.");
      }

      try {
        await clearCart();
      } catch (clearError) {
        console.warn("Failed to clear cart after successful payment:", clearError);
      }

      const successContainer = createElement("div", { class: "success-message" }, [
        createElement("h3", {}, ["Order placed successfully"]),
        createElement("p", {}, [`Order ID: ${createdOrder.orderid}`]),
      ]);

      const printBtn = Button({
        title: "Print Invoice",
        id: "print-invoice-btn",
        events: {
          click: async () => {
            const invoiceWindow = window.open("", "_blank");
            if (!invoiceWindow) {
              Notify("Pop-up blocked! Please allow windows to view invoice.", {
                type: "warning",
                duration: 5000,
              });
              return;
            }

            const profileReady = await ensureProfileReadyForInvoice();

            if (!profileReady) {
              invoiceWindow.close();
              Notify(
                "Please add your name and phone number to your profile before printing an invoice.",
                {
                  type: "warning",
                  duration: 5000,
                  dismissible: true,
                }
              );
              await navigate("/profile");
              return;
            }

            if (!createdOrder) {
              invoiceWindow.close();
              Notify("Order summary is not available yet.", { type: "warning", duration: 3000 });
              return;
            }

            printInvoice(
              createdOrder as unknown as InvoiceOrder,
              createdOrder.items || items,
              invoiceWindow
            );
          },
        },
        classes: "buttonx secondary",
      });

      successContainer.append(printBtn);
      container.replaceChildren(successContainer);
    } catch (err: unknown) {
      console.error("Checkout process error:", err);

      Notify(err instanceof Error ? err.message : "Order processing failed", {
        type: "error",
        duration: 4000,
      });

      (confirmBtn as HTMLButtonElement).disabled = false;
      confirmBtn.textContent = createdOrder ? "Retry Payment" : "Pay & Place Order";
    }
  }
}

export default displayPayment;
