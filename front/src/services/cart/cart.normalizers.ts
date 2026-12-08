import type { CartData, CartItem } from "./cart.types.js";

export function toRupees(paise: unknown): number {
  const value = Number(paise ?? 0);
  return Number.isFinite(value) ? value / 100 : 0;
}

export function toPaise(rupees: unknown): number {
  const value = Number(rupees ?? 0);
  return Number.isFinite(value) ? Math.round(value * 100) : 0;
}

export function formatINR(value: unknown): string {
  const rupees = Number(value ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number.isFinite(rupees) ? rupees : 0);
}

export function flattenCartItems(cartData: unknown): CartItem[] {
  if (Array.isArray(cartData)) {
    return cartData.filter((item): item is CartItem => Boolean(item && typeof item === "object"));
  }

  if (!cartData || typeof cartData !== "object") {
    return [];
  }

  return Object.values(cartData)
    .flatMap((value) => (Array.isArray(value) ? value : []))
    .filter((item): item is CartItem => Boolean(item && typeof item === "object"));
}

export function inferCartItemType(category: unknown, itemType?: unknown): string {
  const explicit = typeof itemType === "string" ? itemType.trim().toLowerCase() : "";
  if (explicit) {
    return explicit;
  }

  const normalizedCategory = typeof category === "string" ? category.trim().toLowerCase() : "";
  if (["crop", "crops", "farm"].some((value) => normalizedCategory.includes(value))) {
    return "crop";
  }
  if (["menu", "food"].some((value) => normalizedCategory.includes(value))) {
    return "menu";
  }
  if (["merch", "merchandise"].some((value) => normalizedCategory.includes(value))) {
    return "merch";
  }
  return "product";
}

export function normalizeCartItem(raw: Record<string, unknown>): CartItem {
  const itemId = raw.itemId ?? raw.id;
  const category =
    String(raw.category || "unknown")
      .trim()
      .toLowerCase() || "unknown";

  return {
    ...raw,
    itemId: itemId as string | number,
    id: raw.id as string | number | undefined,
    quantity: Math.max(1, Math.min(99, Number(raw.quantity) || 1)),
    price: Number(raw.price) || 0,
    category,
    entityId: raw.entityId as string | number | undefined,
    entityType:
      typeof raw.entityType === "string" ? raw.entityType.trim().toLowerCase() : undefined,
    itemName: typeof raw.itemName === "string" ? raw.itemName : undefined,
    itemType: inferCartItemType(category, raw.itemType ?? raw.item_type ?? raw.type),
    entityName: typeof raw.entityName === "string" ? raw.entityName : undefined,
  };
}

export function groupCartByCategory(cartData: unknown): CartData {
  const grouped: CartData = {};

  for (const rawItem of flattenCartItems(cartData)) {
    const item = normalizeCartItem(rawItem as unknown as Record<string, unknown>);
    const category = item.category;

    if (!grouped[category]) {
      grouped[category] = [];
    }

    const entityPart = item.entityId ?? "none";
    const key = `${String(item.itemId ?? "null")}__${String(entityPart)}__${item.entityType ?? ""}`;
    const existingIndex = grouped[category].findIndex(
      (candidate) =>
        `${String(candidate.itemId ?? "null")}__${String(candidate.entityId ?? "none")}__${candidate.entityType ?? ""}` ===
        key
    );

    if (existingIndex >= 0) {
      grouped[category][existingIndex].quantity = Math.max(
        1,
        Math.min(99, grouped[category][existingIndex].quantity + item.quantity)
      );
    } else {
      grouped[category].push(item);
    }
  }

  return grouped;
}

export function getCartItemIdentity(item: CartItem): string {
  return `${String(item.itemId ?? "unknown")}__${String(item.entityId ?? "none")}__${item.entityType ?? ""}`;
}
