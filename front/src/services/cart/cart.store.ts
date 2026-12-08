import type { CartData, CartItem } from "./cart.types.js";
import { getCartItemIdentity, groupCartByCategory, inferCartItemType } from "./cart.normalizers.js";
import { getCart, removeCartItem, updateCartItem } from "./cartAPI.js";

interface PendingQuantityUpdate {
  timerId: number;
  item: CartItem;
}

export class CartStore {
  private data: CartData = {};
  private pending = new Map<string, PendingQuantityUpdate>();
  private listeners = new Set<(cart: CartData) => void>();

  subscribe(listener: (cart: CartData) => void): () => void {
    this.listeners.add(listener);
    listener(this.data);
    return () => this.listeners.delete(listener);
  }

  getData(): CartData {
    return this.data;
  }

  getItems(): CartItem[] {
    return Object.values(this.data).flat();
  }

  async load(): Promise<CartData> {
    const response = await getCart();
    this.data = groupCartByCategory(response);
    this.emit();
    return this.data;
  }

  setData(cartData: unknown): CartData {
    this.data = groupCartByCategory(cartData);
    this.emit();
    return this.data;
  }

  async remove(item: CartItem): Promise<void> {
    const identity = getCartItemIdentity(item);
    this.cancelPending(identity);

    const original = structuredClone(this.data);
    const categoryItems = this.data[item.category];
    if (categoryItems) {
      this.data[item.category] = categoryItems.filter(
        (candidate) => getCartItemIdentity(candidate) !== identity
      );
      if (this.data[item.category].length === 0) {
        delete this.data[item.category];
      }
      this.emit();
    }

    try {
      await removeCartItem({
        itemId: item.itemId,
        itemType: inferCartItemType(item.category, item.itemType),
        category: item.category,
        entityId: item.entityId,
        entityType: item.entityType,
      });
    } catch (error) {
      this.data = original;
      this.emit();
      throw error;
    }
  }

  setQuantity(item: CartItem, quantity: number): void {
    const identity = getCartItemIdentity(item);
    const liveItem = this.findByIdentity(identity);
    if (!liveItem) {
      return;
    }

    liveItem.quantity = Math.max(1, Math.min(99, quantity));
    this.emit();
    this.scheduleQuantityUpdate(liveItem);
  }

  async flushPendingUpdates(): Promise<void> {
    const updates = [...this.pending.values()].map((pending) => {
      window.clearTimeout(pending.timerId);
      this.pending.delete(getCartItemIdentity(pending.item));
      return this.persistQuantity(pending.item);
    });

    await Promise.allSettled(updates);
  }

  async clear(): Promise<void> {
    const original = structuredClone(this.data);
    this.pending.clear();
    this.data = {};
    this.emit();

    try {
      const { clearCart } = await import("./cartAPI.js");
      await clearCart();
    } catch (error) {
      this.data = original;
      this.emit();
      throw error;
    }
  }

  private findByIdentity(identity: string): CartItem | undefined {
    return this.getItems().find((item) => getCartItemIdentity(item) === identity);
  }

  private cancelPending(identity: string): void {
    const pending = this.pending.get(identity);
    if (!pending) {
      return;
    }
    window.clearTimeout(pending.timerId);
    this.pending.delete(identity);
  }

  private scheduleQuantityUpdate(item: CartItem): void {
    const identity = getCartItemIdentity(item);
    this.cancelPending(identity);

    const timerId = window.setTimeout(async () => {
      this.pending.delete(identity);
      await this.persistQuantity(item).catch(() => undefined);
    }, 300);

    this.pending.set(identity, { timerId, item });
  }

  private async persistQuantity(item: CartItem): Promise<void> {
    try {
      await updateCartItem({
        itemId: item.itemId,
        itemType: inferCartItemType(item.category, item.itemType),
        category: item.category,
        quantity: item.quantity,
        entityId: item.entityId,
        entityType: item.entityType,
      });
    } catch (error) {
      // Revert only this item. The latest server state cannot be assumed.
      await this.load().catch(() => undefined);
      throw error;
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.data);
    }
  }
}

export const cartStore = new CartStore();
