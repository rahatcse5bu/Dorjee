/**
 * Self-check for Dorjee Market purchases: price, delivery, refund and customer limits. No database.
 * Run from apps/api: npx ts-node --project tsconfig.json test/market.check.ts
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { model } from "mongoose";
import { CustomerLimitsService } from "../src/modules/customers/customer-limits.service";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { Shop, ShopSchema } from "../src/modules/shops/schemas/shop.schema";
import { UpdatePlatformSettingsDto } from "../src/modules/subscriptions/dto/update-platform-settings.dto";
import { PlatformSettingsService } from "../src/modules/subscriptions/platform-settings.service";
import { SubscriptionsService } from "../src/modules/subscriptions/subscriptions.service";

const shopId = "64b000000000000000000001";
const lean = <T>(value: T) => ({ select: () => ({ lean: async () => value }), lean: async () => value });

function setup(options: { status?: string; override?: number | null } = {}) {
  const shop = { extraCustomers: 0, customerLimitOverride: options.override ?? null, appCustomerLimitOverride: null };
  const log: string[] = [];
  const settings = new PlatformSettingsService({
    findOne: () => lean({ customerPacks: [{ qty: 500, priceBdt: 300, regularBdt: 400, active: true }, { qty: 900, priceBdt: 1, regularBdt: 0, active: false }] }),
  } as never);
  const status = options.status ?? "active";
  const subs = {
    getAccess: async () => ({ locked: false, status, planCode: "MONTHLY" }),
    activate: async () => log.push("activate"),
    revoke: async (_id: string, months: number) => log.push(`revoke ${months}`),
    addExtraCustomers: async (_id: string, qty: number) => (shop.extraCustomers = Math.max(0, shop.extraCustomers + qty)),
  };
  const limits = new CustomerLimitsService({ countDocuments: async () => 1000 } as never, { findById: () => lean(shop) } as never, settings, subs as never);
  // One stored payment is enough: every query returns it.
  let stored: Record<string, unknown> = {};
  const doc = () => Object.assign(stored, { save: async () => {}, toObject: () => stored });
  const payments = new PaymentsService(
    {
      exists: async () => null,
      create: async (p: Record<string, unknown>) => (stored = { _id: "p1", id: "p1", ...p }),
      findById: async () => doc(),
      findOne: async () => doc(),
      findOneAndUpdate: async (_q: unknown, set: object) => Object.assign(doc(), set),
      findByIdAndUpdate: async (_q: unknown, { $push: _p, ...set }: { $push?: unknown }) => Object.assign(doc(), set),
      updateOne: async (_q: unknown, set: object) => Object.assign(stored, set),
    } as never,
    subs as never,
    {
      enabled: true,
      createPayment: async () => ({ statusCode: "0000", paymentID: "b1", bkashURL: "https://bkash" }),
      executePayment: async () => ({ transactionStatus: "Completed", amount: "300", paymentID: "b1", trxID: "T1" }),
    } as never,
    settings,
    { recordUse: async () => log.push("coupon") } as never,
    limits,
  );
  return { shop, log, payments, limits, settings };
}

const manual = { shopId, senderNumber: "01712345678", transactionId: "T1" };

(async () => {
  Object.assign(process.env, { BKASH_USER_NAME: "u", BKASH_PASSWORD: "p", BKASH_APP_KEY: "k", BKASH_APP_SECRET: "s" });

  // Send Money: priced by us, nothing given until approval, then the limit rises; the plan is untouched.
  const a = setup();
  const p = (await a.payments.createManual({ ...manual, extraCustomers: 500 })) as unknown as Record<string, unknown>;
  assert.deepEqual([p.amountBdt, p.payableBdt, p.planCode, p.months, p.extraCustomers, p.status], [300, 306, "ADDON", 0, 500, "pending"]);
  assert.equal(a.shop.extraCustomers, 0);
  await assert.rejects(a.limits.assertCanAddCustomers(shopId));
  await a.payments.approve("p1", "admin");
  assert.equal((await a.limits.usage(shopId)).customers.limit, 1500);
  await a.limits.assertCanAddCustomers(shopId, 500);
  await assert.rejects(a.limits.assertCanAddCustomers(shopId, 501));
  await assert.rejects(a.payments.approve("p1", "admin"), /already reviewed/);

  // A partial refund keeps the add-on; the full one takes it back. No months are touched.
  await a.payments.refund("p1", "admin", { amountBdt: 100, reason: "x", refundTrxId: "R1" });
  assert.equal(a.shop.extraCustomers, 500);
  await a.payments.refund("p1", "admin", { reason: "x", refundTrxId: "R2" });
  assert.equal(a.shop.extraCustomers, 0);
  assert.deepEqual(a.log, []);

  // bKash checkout installs at once, returns to the Market, and a reloaded callback doesn't install twice.
  const b = setup();
  await b.payments.createBkash({ shopId, extraCustomers: 500, callbackURL: "x" });
  assert.match(await b.payments.completeBkash("b1", "success"), /\/market\?bkash=success/);
  await b.payments.completeBkash("b1", "success");
  assert.equal(b.shop.extraCustomers, 500);

  // Plans still work as before.
  const plan = setup();
  const paid = (await plan.payments.createManual({ ...manual, planCode: "MONTHLY" })) as unknown as Record<string, unknown>;
  assert.deepEqual([paid.amountBdt, paid.planCode, paid.months], [500, "MONTHLY", 1]);
  await plan.payments.approve("p1", "admin");
  await plan.payments.refund("p1", "admin", { reason: "x", refundTrxId: "R1" });
  assert.deepEqual(plan.log, ["activate", "coupon", "revoke 1"]);

  // Refused: unknown or hidden packs, coupons, trial shops, shops without a limit.
  const buy = (s: ReturnType<typeof setup>, extra: object) => s.payments.createManual({ ...manual, extraCustomers: 500, ...extra });
  await assert.rejects(buy(setup(), { extraCustomers: 7 }), /not available/);
  await assert.rejects(buy(setup(), { extraCustomers: 900 }), /not available/);
  await assert.rejects(buy(setup(), { couponCode: "X" }), /Coupons/);
  await assert.rejects(buy(setup({ status: "trial" }), {}), /paid plan/);
  await assert.rejects(buy(setup({ override: 0 }), {}), /no customer limit/);

  // An admin's own limit gets the extra on top.
  const o = setup({ override: 2000 });
  o.shop.extraCustomers = 500;
  assert.equal((await o.limits.usage(shopId)).customers.limit, 2500);

  // Only packs on sale are listed; nothing is on sale until an admin turns it on.
  assert.deepEqual((await a.settings.purchasablePacks()).map((x) => [x.qty, x.regularBdt, x.payableBdt]), [[500, 400, 306]]);
  assert.deepEqual(await new PlatformSettingsService({ findOne: () => lean(null) } as never).purchasablePacks(), []);

  // The atomic "never below 0" update survives mongoose's casting.
  let sent: unknown;
  const ShopModel = model(Shop.name, ShopSchema);
  await new SubscriptionsService({} as never, {} as never, {
    updateOne: async (q: object, u: never) => {
      const query = ShopModel.updateOne(q, u);
      sent = (query as unknown as { _castUpdate: (u: unknown) => unknown })._castUpdate(query.getUpdate());
    },
  } as never).addExtraCustomers(shopId, -500);
  assert.deepEqual(sent, [{ $set: { extraCustomers: { $max: [0, { $add: [{ $ifNull: ["$extraCustomers", 0] }, -500] }] } } }]);

  // Settings refuse two packs of the same size, and bad prices.
  const pack = { qty: 500, priceBdt: 300, regularBdt: 0, active: true };
  const errors = (customerPacks: object[]) => validateSync(plainToInstance(UpdatePlatformSettingsDto, { customerPacks }), { whitelist: true, forbidNonWhitelisted: true }).length;
  assert.deepEqual([errors([pack]), errors([]), errors([pack, pack]), errors([{ ...pack, priceBdt: 0 }])], [0, 0, 1, 1]);
  console.log("market.check: all passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
