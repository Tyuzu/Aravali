import { apiFetch } from "../../api/api.js";

export type StorefrontKind = "all" | "merch" | "product" | "tool";

export interface StorefrontItem {
  kind: "merch" | "product" | "tool";
  id: string;
  name: string;
  description?: string;
  price: number;
  discount?: number;
  stock: number;
  category?: string;
  sku?: string;
  image?: string;
  images?: string[];
  source: "merch" | "product";
  sourceEntityId?: string;
  sourceEntityType?: string;
  featured?: boolean;
  availableFrom?: string;
  availableTo?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StorefrontResponse {
  owner: { type: "user"; id: string };
  items: StorefrontItem[];
  total: number;
  page: number;
  limit: number;
  counts: { merch: number; products: number; tools: number };
}

export async function fetchMyStorefront(options: Record<string, string | number> = {}) {
  const query = new URLSearchParams();
  Object.entries(options).forEach(([key, value]) => query.set(key, String(value)));
  const suffix = query.size ? `?${query.toString()}` : "";
  return await apiFetch<StorefrontResponse>(`/storefront/mine${suffix}`, "GET");
}

export async function fetchUserStorefront(
  userId: string,
  options: Record<string, string | number> = {}
) {
  const query = new URLSearchParams();
  Object.entries(options).forEach(([key, value]) => query.set(key, String(value)));
  const suffix = query.size ? `?${query.toString()}` : "";
  return await apiFetch<StorefrontResponse>(
    `/storefront/u/${encodeURIComponent(userId)}${suffix}`,
    "GET"
  );
}
