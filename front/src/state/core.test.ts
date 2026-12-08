import assert from "node:assert/strict";
import test from "node:test";

import { normalizeAuth, normalizePermissions, normalizeRoles } from "./auth.js";

test("normalizeAuth preserves authenticated state and unique roles", () => {
  const auth = normalizeAuth({
    accessToken: "token-123",
    roles: ["admin", "admin", "seller"],
    user: { id: 5, username: "demo" },
  });

  assert.equal(auth.isAuthenticated, true);
  assert.deepEqual(auth.roles, ["admin", "seller"]);
  assert.equal(auth.user?.username, "demo");
});

test("normalizeRoles filters empty and duplicate values", () => {
  assert.deepEqual(normalizeRoles(["a", "", null, "a", undefined]), ["a"]);
  assert.deepEqual(normalizeRoles(null), []);
  assert.deepEqual(normalizeRoles(" admin "), ["admin"]);
});

test("normalizePermissions trims and deduplicates values", () => {
  assert.deepEqual(normalizePermissions(["read", " read ", "write", null]), ["read", "write"]);
  assert.deepEqual(normalizePermissions("publish"), ["publish"]);
  assert.deepEqual(normalizePermissions(undefined), []);
});

test("normalizeAuth exposes refresh lifecycle states", () => {
  const refreshing = normalizeAuth({ loading: true, status: "refreshing", accessToken: "token" });
  assert.equal(refreshing.status, "refreshing");
  assert.equal(refreshing.loading, true);

  const unauthenticated = normalizeAuth({
    loading: false,
    status: "unauthenticated",
    accessToken: null,
    isAuthenticated: false,
  });
  assert.equal(unauthenticated.status, "unauthenticated");
  assert.equal(unauthenticated.isAuthenticated, false);
});
