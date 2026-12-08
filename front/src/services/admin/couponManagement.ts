import { apiFetch } from "../../api/api.js";

export interface Coupon {
  id?: string;
  code: string;
  discount: number;
  expiresAt?: string;
  active: boolean;
  entityId?: string;
  entityType: "general" | "product" | "merch" | "crop";
  createdAt?: string;
  updatedAt?: string;
}

export interface CouponPayload {
  code: string;
  discount: number;
  expiresAt?: string;
  active: boolean;
  entityId?: string;
  entityType: Coupon["entityType"];
}

export async function listCoupons(): Promise<Coupon[]> {
  return await apiFetch<Coupon[]>("/admin/coupons", "GET");
}

export async function createCoupon(payload: CouponPayload): Promise<Coupon> {
  return await apiFetch<Coupon>("/admin/coupons", "POST", payload);
}

export async function updateCoupon(
  id: string,
  payload: Partial<CouponPayload>
): Promise<{ message: string }> {
  return await apiFetch<{ message: string }>(
    `/admin/coupons/${encodeURIComponent(id)}`,
    "PUT",
    payload
  );
}

export async function deleteCoupon(id: string): Promise<{ message: string }> {
  return await apiFetch<{ message: string }>(`/admin/coupons/${encodeURIComponent(id)}`, "DELETE");
}
