import test from "node:test";
import assert from "node:assert/strict";

import {
  flattenCartItems,
  groupCartByCategory,
  inferCartItemType,
  toPaise,
  toRupees,
} from "./cart.normalizers.js";

test("flattenCartItems supports arrays and category records", () => {
  assert.equal(flattenCartItems([{ itemId: "a", quantity: 1 }]).length, 1);
  assert.equal(flattenCartItems({ products: [{ itemId: "a", quantity: 1 }] }).length, 1);
});

test("groupCartByCategory merges duplicate item and entity identities", () => {
  const grouped = groupCartByCategory([
    { itemId: "a", entityId: "v1", category: "products", quantity: 2, price: 100 },
    { itemId: "a", entityId: "v1", category: "products", quantity: 3, price: 100 },
  ]);

  assert.equal(grouped.products.length, 1);
  assert.equal(grouped.products[0].quantity, 5);
});

test("currency conversion uses paise consistently", () => {
  assert.equal(toRupees(1250), 12.5);
  assert.equal(toPaise(12.5), 1250);
});

test("itemType is inferred for legacy cart payloads", () => {
  assert.equal(inferCartItemType("flour"), "product");
  assert.equal(inferCartItemType("crops"), "crop");
  assert.equal(inferCartItemType("menu"), "menu");
  assert.equal(inferCartItemType("unknown", "merch"), "merch");
});

test("mixed category items infer distinct item types", () => {
  assert.equal(inferCartItemType("crops", "vegetables"), "vegetables");
  assert.equal(inferCartItemType("products", "tool"), "tool");
});
