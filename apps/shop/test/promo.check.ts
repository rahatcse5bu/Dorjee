/**
 * Self-check for which offer a shop sees. Run from apps/shop:
 * npx ts-node --transpile-only -O '{"module":"commonjs","moduleResolution":"node"}' test/promo.check.ts
 */
import assert from "node:assert/strict";
import { pickPromo, promoDue } from "../lib/promo";

const plans = [
  { code: "MONTHLY", months: 1, priceBdt: 500, regularBdt: 500 },
  { code: "YEARLY", months: 12, priceBdt: 5100, regularBdt: 6000 },
];
const packs = [{ qty: 1000, priceBdt: 500, regularBdt: 500 }, { qty: 500, priceBdt: 300, regularBdt: 300 }];
const market = (used: number, limit: number, planCode: string | null, onSale = packs) => ({
  packs: onSale,
  canBuy: true,
  usage: { trial: !planCode, planCode, customers: { used, limit, source: "platform" as const }, appCustomers: { used: 0, limit: 0, source: "platform" as const } },
});

const trial = pickPromo("trial", plans, market(5, 50, null));
assert.ok(trial?.kind === "trial" && trial.plan.code === "YEARLY" && trial.perDay === 14 && trial.regular === 6000);
const save = pickPromo("active", plans, market(5, 1000, "MONTHLY"));
assert.ok(save?.kind === "save" && save.monthlyNow === 500 && save.monthlyThen === 425);
const room = pickPromo("active", plans, market(800, 1000, "YEARLY"));
assert.ok(room?.kind === "room" && room.pack.qty === 500);

// Nothing to sell: best plan already, no limit, packs off sale, overdue, or no plans.
assert.equal(pickPromo("active", plans, market(5, 1000, "YEARLY")), null);
assert.equal(pickPromo("active", plans, market(9000, 0, "YEARLY")), null);
assert.equal(pickPromo("active", plans, market(990, 1000, "YEARLY", [])), null);
assert.equal(pickPromo("past_due", plans, market(990, 1000, "MONTHLY")), null);
assert.equal(pickPromo("trial", [], market(5, 50, null)), null);

const day = 86_400_000;
assert.ok(promoDue("trial", 0, 100 * day));
assert.ok(!promoDue("trial", 98 * day, 100 * day) && promoDue("trial", 97 * day, 100 * day));
assert.ok(!promoDue("save", 80 * day, 100 * day));
console.log("promo.check: all passed");
