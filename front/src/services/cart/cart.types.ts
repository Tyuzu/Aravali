export type CartCategory = string;

export interface CartItem {
  itemId: string | number;
  id?: string | number;
  entityId?: string | number;
  entityType?: string;
  category: CartCategory;
  quantity: number;
  price: number;
  itemName?: string;
  itemType?: string;
  entityName?: string;
  discount?: number;
  [key: string]: unknown;
}

export type CartData = Record<CartCategory, CartItem[]>;
export type SectionTotals = Record<CartCategory, number>;

export interface CartMutationPayload {
  itemId: string | number;
  itemType?: string;
  category: CartCategory;
  quantity?: number;
  entityId?: string | number;
  entityType?: string;
}

export interface CouponValidation {
  valid?: boolean;
  discount?: number;
  message?: string;
}

export interface CheckoutSession {
  items?: CartItem[] | Record<CartCategory, CartItem[]>;
  category?: CartCategory;
  address?: string;
  couponCode?: string;
  subtotal?: number;
  discount?: number;
  tax?: number;
  delivery?: number;
  total?: number;
  [key: string]: unknown;
}

export interface CartApiResponse {
  success?: boolean;
  message?: string;
  [key: string]: unknown;
}
