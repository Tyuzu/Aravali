import { apiFetch } from "../../api/api.js";
import type {
  CartApiResponse,
  CartItem,
  CartMutationPayload,
  CouponValidation,
  CheckoutSession,
} from "./cart.types.js";

export interface CheckoutPayload {
  address?: string;
  items: Record<string, unknown[]>;
  coupon?: string | null;
}

export async function getCart(): Promise<CartItem[] | Record<string, CartItem[]>> {
  return apiFetch<CartItem[] | Record<string, CartItem[]>>("/cart", "GET");
}

export async function addCartItem(payload: Record<string, unknown>): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>("/cart", "POST", payload);
}

export async function removeCartItem(payload: CartMutationPayload): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>("/cart/item", "DELETE", payload);
}

export async function updateCartItem(payload: CartMutationPayload): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>("/cart/item", "PATCH", payload);
}

export async function clearCart(): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>("/cart", "DELETE");
}

export async function updateCartCategory(
  category: string,
  items: unknown
): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>("/cart/update", "POST", { category, items });
}

export async function validateCoupon(
  code: string,
  subtotal: number,
  entityId = "general",
  entityType = "general",
  entityIds: string[] = [],
  entityTypes: string[] = []
): Promise<CouponValidation> {
  return apiFetch<CouponValidation>("/coupon/validate", "POST", {
    code: code.trim(),
    cart: subtotal,
    entityid: entityId,
    entitytype: entityType,
    entityids: entityIds,
    entitytypes: entityTypes,
  });
}

export async function createCheckoutSession(
  payload: CheckoutPayload
): Promise<CheckoutSession & CartApiResponse> {
  return apiFetch<CheckoutSession & CartApiResponse>("/checkout/session", "POST", payload);
}

export async function getMyOrders(): Promise<unknown[]> {
  return apiFetch<unknown[]>("/order/mine", "GET");
}

export async function createCartOrder(
  payload: CheckoutPayload
): Promise<CartApiResponse & Record<string, unknown>> {
  return apiFetch<CartApiResponse & Record<string, unknown>>("/order", "POST", payload);
}

export async function submitRefundRequest(
  orderId: string,
  reason: string
): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>("/refunds/request", "POST", { order_id: orderId, reason });
}

export async function fetchMyRefunds(skip = 0, limit = 10): Promise<unknown[]> {
  return apiFetch<unknown[]>(
    `/refunds/my-requests?skip=${Number(skip)}&limit=${Number(limit)}`,
    "GET"
  );
}

export async function approveRefundRequest(
  refundId: string,
  notes: string
): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>(`/refunds/${encodeURIComponent(refundId)}/approve`, "POST", {
    notes: notes.trim(),
  });
}

export async function rejectRefundRequest(
  refundId: string,
  notes: string
): Promise<CartApiResponse> {
  return apiFetch<CartApiResponse>(`/refunds/${encodeURIComponent(refundId)}/reject`, "POST", {
    notes: notes.trim(),
  });
}

export async function getAdminRefunds(
  status = "",
  orderType = "",
  skip = 0,
  limit = 20
): Promise<unknown[]> {
  const params = new URLSearchParams({ skip: String(skip), limit: String(limit) });
  if (status) {
    params.append("status", status);
  }
  if (orderType) {
    params.append("order_type", orderType);
  }
  return apiFetch<unknown[]>(`/refunds/all?${params.toString()}`, "GET");
}

export default {
  getCart,
  addCartItem,
  removeCartItem,
  updateCartItem,
  clearCart,
  updateCartCategory,
  validateCoupon,
  createCheckoutSession,
  getMyOrders,
  createCartOrder,
  submitRefundRequest,
  fetchMyRefunds,
  approveRefundRequest,
  rejectRefundRequest,
  getAdminRefunds,
};
