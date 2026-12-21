/**
 * Self-check for shop feature switches and how they limit permissions.
 * Run from apps/api: npx ts-node --project tsconfig.json test/features.check.ts
 */
import assert from "node:assert/strict";
import { effectiveFeatures, isFeatureOn, offFeatures } from "../src/modules/shops/features";
import { PermissionsService } from "../src/modules/permissions/permissions.service";
import type { AuthUser } from "../src/modules/common/auth-user";

type FakeShop = { features?: Record<string, boolean>; adminFeatures?: Record<string, boolean>; rolePermissions?: unknown };
const service = (shop: FakeShop) =>
  new PermissionsService({ findById: () => ({ select: () => ({ lean: async () => shop }) }) } as never);
const owner = { sub: "u1", role: "shop_owner", shopId: "s1" } as AuthUser;
const staff = { sub: "u2", role: "shop_staff", shopId: "s1" } as AuthUser;

(async () => {
  // Only known features that are off are stored.
  assert.deepEqual(offFeatures({ reports: false, bogus: false, orderNotes: true, inventory: "no" }), { reports: false });

  // Everything is on by default; either side can switch off; the shop can't undo Dorjee's switch.
  assert.equal(isFeatureOn({}, "reports"), true);
  assert.equal(isFeatureOn({ features: { reports: false } }, "reports"), false);
  assert.equal(isFeatureOn({ adminFeatures: { staff: false }, features: { staff: true } }, "staff"), false);
  assert.equal(Object.values(effectiveFeatures(null)).every(Boolean), true);

  // Fabric & style switches off its four fields; one field off leaves the rest on.
  const noDetails = effectiveFeatures({ features: { orderFabricDetails: false } });
  assert.deepEqual(
    [noDetails.orderFabricSource, noDetails.orderFabricName, noDetails.orderFabricColor, noDetails.orderStyleNotes, noDetails.orderFabricPrice],
    [false, false, false, false, true],
  );
  const noColor = effectiveFeatures({ adminFeatures: { orderFabricColor: false } });
  assert.deepEqual([noColor.orderFabricColor, noColor.orderFabricName, noColor.orderFabricDetails], [false, true, true]);

  // A switched-off module is closed to everyone, owner included; other modules are untouched.
  const off = service({ adminFeatures: { reports: false }, features: { inventory: false } });
  const ownerPerms = await off.forUser(owner, "s1");
  assert.equal(ownerPerms.reports, "none");
  assert.equal(ownerPerms.inventory, "none");
  assert.equal(ownerPerms.orders, "manage");
  assert.equal(await off.can(owner, "s1", "reports", "view"), false);
  assert.equal(await off.can(owner, "s1", "staff", "manage"), true);
  assert.equal((await off.forUser(staff, "s1")).inventory, "none");
  assert.equal((await off.forUser(staff, "s1")).orders, "manage");

  // A shop with nothing switched off keeps today's permissions.
  assert.equal(await service({}).can(owner, "s1", "reports", "manage"), true);
  assert.equal((await service({}).forUser(staff, "s1")).inventory, "manage");
  console.log("features.check: all passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
