import { createElement } from "../../../components/createElement.js";
import Button from "../../../components/base/Button.js";
import {
  capitalize,
  contactBuyer,
  formatOrderDate,
  getOrderStatusClass,
  getPaymentStatusClass,
  getOrderValue,
  normalizeOrderId,
  OrderData,
} from "./orderHelpers.js";
import { markOrderDelivered, markOrderPaid, rejectOrder, acceptOrder } from "./orderUtils.js";

function canAccept(status: unknown): boolean {
  return String(status || "").toLowerCase() === "pending";
}

function canMarkPaid(status: unknown): boolean {
  return String(status || "").toLowerCase() === "accepted";
}

function canDeliver(status: unknown): boolean {
  return String(status || "").toLowerCase() === "paid";
}

function canReject(status: unknown): boolean {
  const normalized = String(status || "").toLowerCase();
  return normalized === "pending" || normalized === "accepted";
}

export function renderOrderCard(order: OrderData, onRefresh?: () => void): HTMLElement {
  const orderId = normalizeOrderId(order);
  const statusClass = getOrderStatusClass(order.status);
  const paymentClass = getPaymentStatusClass(order.payment);
  const buyerName = getOrderValue(order, "buyer", "name", "customerName") || "—";
  const contactValue = getOrderValue(order, "contact", "phone", "email");
  const contact =
    typeof contactValue === "string" || typeof contactValue === "number"
      ? String(contactValue)
      : "";
  const cropName = getOrderValue(order, "crop", "cropName", "itemName", "productName") || "—";
  const quantity = getOrderValue(order, "qty", "quantity", "requestedQty");
  const unit = getOrderValue(order, "unit", "itemUnit") || "";
  const orderDateValue = getOrderValue(order, "orderDate", "createdAt", "created_at");
  const orderDate = formatOrderDate(
    typeof orderDateValue === "string" || typeof orderDateValue === "number" ? orderDateValue : null
  );
  const deliveryDateValue = getOrderValue(order, "deliveryDate", "expectedDelivery", "deliveredAt");
  const deliveryDate = formatOrderDate(
    typeof deliveryDateValue === "string" || typeof deliveryDateValue === "number"
      ? deliveryDateValue
      : null
  );
  const address = getOrderValue(order, "address", "deliveryAddress", "shippingAddress") || "—";
  const payment = capitalize(getOrderValue(order, "payment", "paymentMethod") || "pending");
  const farmName = getOrderValue(order, "farm", "farmName", "farmid") || "—";

  const handleContact = () => {
    contactBuyer(contact);
  };

  const handleAccepted = async () => {
    const success = await acceptOrder(orderId);
    if (success) {
      onRefresh?.();
    }
  };

  const handleMarkedPaid = async () => {
    const success = await markOrderPaid(orderId);
    if (success) {
      onRefresh?.();
    }
  };

  const handleDelivered = async () => {
    const success = await markOrderDelivered(orderId);
    if (success) {
      onRefresh?.();
    }
  };

  const handleReject = async () => {
    const success = await rejectOrder(orderId);
    if (success) {
      onRefresh?.();
    }
  };

  return createElement("div", { class: "order-card" }, [
    createElement("div", { class: "order-header" }, [
      createElement("h3", {}, [`Order #${orderId}`]),
      createElement("span", { class: `status-badge ${statusClass}` }, [capitalize(order.status)]),
    ]),

    createElement("div", { class: "order-info" }, [
      createElement("p", {}, [createElement("strong", {}, ["Buyer:"]), ` ${buyerName}`]),
      createElement("p", {}, [createElement("strong", {}, ["Contact:"]), ` ${contact}`]),
      createElement("p", {}, [createElement("strong", {}, ["Farm:"]), ` ${farmName}`]),
      createElement("p", {}, [createElement("strong", {}, ["Crop:"]), ` ${cropName}`]),
      createElement("p", {}, [
        createElement("strong", {}, ["Quantity:"]),
        ` ${quantity ? `${quantity}${unit ? ` ${unit}` : ""}` : "—"}`,
      ]),
      createElement("p", {}, [createElement("strong", {}, ["Order Date:"]), ` ${orderDate}`]),
      createElement("p", {}, [createElement("strong", {}, ["Delivery Date:"]), ` ${deliveryDate}`]),
      createElement("p", {}, [createElement("strong", {}, ["Address:"]), ` ${address}`]),
      createElement("p", { class: `payment-status ${paymentClass}` }, [
        createElement("strong", {}, ["Payment:"]),
        ` ${payment}`,
      ]),
    ]),

    createElement(
      "div",
      { class: "order-actions" },
      [
        Button({
          title: "Contact",
          id: `contact-${orderId}`,
          events: { click: handleContact },
          classes: "secondary-button",
        }),

        canAccept(order.status)
          ? Button({
              title: "Accept",
              id: `accept-${orderId}`,
              events: { click: handleAccepted },
              classes: "secondary-button",
            })
          : null,

        canMarkPaid(order.status)
          ? Button({
              title: "Mark Paid",
              id: `markpaid-${orderId}`,
              events: { click: handleMarkedPaid },
              classes: "secondary-button",
            })
          : null,

        canDeliver(order.status)
          ? Button({
              title: "Delivered",
              id: `deliver-${orderId}`,
              events: { click: handleDelivered },
              classes: "secondary-button",
            })
          : null,

        canReject(order.status)
          ? Button({
              title: "Reject",
              id: `reject-${orderId}`,
              events: { click: handleReject },
              classes: "secondary-button",
            })
          : null,
      ].filter(Boolean)
    ),
  ]);
}
