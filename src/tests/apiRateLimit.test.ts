import { test } from "node:test";
import assert from "node:assert/strict";
import { ApiRequestBudget } from "../server/apiRateLimit";
import {
  isActiveAdminMembership,
  isActiveStatus,
} from "../shared/accountStatus";
import { loopbackEmulatorHost } from "../shared/emulatorHosts";
test("request budgets bound bursts, isolate identities and methods, and recover after expiry", () => {
  let now = 0;
  const budget = new ApiRequestBudget(
    { ip: 2, read: 2, write: 1, public: 2 },
    () => now,
    4,
  );
  assert.equal(budget.consume("write", "admin"), 0);
  assert.equal(budget.consume("write", "admin"), 60);
  assert.equal(budget.consume("read", "admin"), 0);
  assert.equal(budget.consume("write", "other"), 0);
  assert.equal(budget.consume("ip", "first"), 0);
  assert.equal(budget.consume("ip", "new-key"), 60);
  now = 61000;
  assert.equal(budget.consume("ip", "new-key"), 0);
  assert.equal(budget.consume("write", "admin"), 0);
  assert.throws(
    () => new ApiRequestBudget({ ip: 0, read: 1, write: 1, public: 1 }),
    /Invalid/,
  );
});
test("only valid active statuses and memberships authorize privileged access", () => {
  assert.equal(isActiveStatus(undefined), true);
  assert.equal(isActiveStatus("active"), true);
  for (const status of [
    false,
    null,
    "disabled",
    "pending",
    "suspended",
    "deactivated",
    0,
    "",
  ])
    assert.equal(isActiveStatus(status), false);
  assert.equal(isActiveAdminMembership({}), true);
  assert.equal(isActiveAdminMembership({ enabled: true }), true);
  for (const enabled of [false, "true", null, 1])
    assert.equal(isActiveAdminMembership({ enabled }), false);
});
test("custom emulator endpoints remain loopback-only and have valid ports", () => {
  assert.equal(loopbackEmulatorHost("127.0.0.1:9198"), "127.0.0.1:9198");
  for (const host of [
    "example.com:8080",
    "0.0.0.0:8080",
    "127.0.0.1:0",
    "localhost:99999",
    "http://localhost:8080",
  ])
    assert.throws(() => loopbackEmulatorHost(host));
});
test("public catalog projection supports legacy display defaults without changing prices, locks or stored metadata", async () => {
  const { publicAdminProjection } = await import(
    "../server/adminPublicProjection"
  );
  const { DEMO_SERVICES } = await import("../services/demoData");
  const legacy = structuredClone(DEMO_SERVICES) as any[];
  delete legacy[0].visionPricing.showOriginal;
  delete legacy[0].visionPricing.showDiscounted;
  delete legacy[0].visionPricing.buttonLabel;
  legacy[0].internalMemo = "must stay private";
  const result = publicAdminProjection("services", legacy);
  assert.equal(result[0].price, legacy[0].price);
  assert.equal(result[0].isActive, legacy[0].isActive);
  assert.equal(result[0].visionPricing.showOriginal, false);
  assert.equal(result[0].visionPricing.showDiscounted, false);
  assert.equal(
    result[0].visionPricing.discounted,
    legacy[0].visionPricing.discounted,
  );
  assert.equal(result[0].internalMemo, undefined);
  assert.equal(legacy[0].visionPricing.buttonLabel, undefined);
});

test('resource identifiers cannot be coerced from numbers or booleans', async () => {
  const { validAdminResource } = await import('../shared/adminResources');
  const review = { id: 'valid-id', clientName: 'Synthetic', serviceUsed: 'Astrology', date: '2026-01-01', quote: 'Review', rating: 5, order: 1, isApproved: false, hasMedicalClaims: false };
  assert.equal(validAdminResource('reviews', [review]), true);
  for (const id of [42, true, null]) assert.equal(validAdminResource('reviews', [{ ...review, id }]), false);
});
