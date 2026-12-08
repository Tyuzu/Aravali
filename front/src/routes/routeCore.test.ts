import assert from "node:assert/strict";
import test from "node:test";

import {
  classifyGuardResult,
  compileRoutePattern,
  getRouteIdentity,
  matchRoutePattern,
  normalizeRoutePath,
  parseRouteQuery,
} from "./routeCore.js";

test("normalizes hash and history route paths", () => {
  assert.equal(normalizeRoutePath("#/crop/tomato?tab=detail#facts"), "/crop/tomato");
  assert.equal(normalizeRoutePath("/crop/tomato/"), "/crop/tomato");
});

test("matches static and dynamic routes with decoded params", () => {
  assert.deepEqual(matchRoutePattern("/crop/:id", "/crop/to%20mato"), { id: "to mato" });
  assert.equal(matchRoutePattern("/crop/:id", "/farms/1"), null);
  assert.deepEqual(matchRoutePattern("/files/*path", "/files/a/b/c"), { path: "a/b/c" });
});

test("compiles route patterns with specificity scores", () => {
  const staticRoute = compileRoutePattern("/crop/tomato");
  const dynamicRoute = compileRoutePattern("/crop/:id");
  assert.ok(staticRoute.score > dynamicRoute.score);
});

test("parses repeated query keys without losing values", () => {
  assert.deepEqual(parseRouteQuery("?sort=price&tag=farm&tag=organic"), {
    sort: "price",
    tag: "organic",
  });
});

test("classifies guard outcomes consistently", () => {
  assert.deepEqual(classifyGuardResult(false), { type: "abort" });
  assert.deepEqual(classifyGuardResult("/login"), { type: "redirect", target: "/login" });
  assert.deepEqual(classifyGuardResult(true), { type: "allow" });
});

test("creates stable route cache identities", () => {
  assert.equal(
    getRouteIdentity("/crop/:id", { id: "tomato" }, "/crop/tomato"),
    "/crop/:id?id=tomato"
  );
});
