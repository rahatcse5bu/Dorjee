/**
 * Self-check that paying keeps the time a shop has left, and a refund takes only the plan back. No database.
 * Run from apps/api: npx ts-node --project tsconfig.json test/activate.check.ts
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { addDays, addMonths } from "../src/modules/subscriptions/plans";
import { SubscriptionsService } from "../src/modules/subscriptions/subscriptions.service";

const plan = { code: "YEARLY", months: 12, priceBdt: 5100 };

function setup(stored: Record<string, unknown> | null) {
  const service = new SubscriptionsService(
    {
      findOne: () => ({ lean: async () => stored }),
      findOneAndUpdate: (_q: unknown, set: object) => ({ lean: async () => (stored = { ...stored, ...set }) }),
    } as never,
    {} as never,
    {} as never,
  );
  const pay = async () => (await service.activate("s1", plan)) as unknown as { status: string; nextBillingDate: Date; trialEndsAt: Date | null };
  return { service, pay };
}

const near = (a: Date, b: Date) => assert.ok(Math.abs(a.getTime() - b.getTime()) < 5000, `${a.toISOString()} vs ${b.toISOString()}`);

void (async () => {
  const now = new Date();
  const [soon, past] = [addDays(now, 5), addDays(now, -5)];

  // Unused trial days are added to the plan.
  const trial = setup({ status: "trial", trialEndsAt: soon, nextBillingDate: soon });
  const paid = await trial.pay();
  assert.equal(paid.status, "active");
  assert.equal(paid.trialEndsAt, null);
  near(paid.nextBillingDate, addMonths(soon, 12));
  // Paying again extends from there.
  near((await trial.pay()).nextBillingDate, addMonths(addMonths(soon, 12), 12));

  // A refund leaves just the trial days.
  const refunded = setup({ status: "trial", trialEndsAt: soon });
  await refunded.pay();
  near(((await refunded.service.revoke("s1", 12)) as unknown as { nextBillingDate: Date }).nextBillingDate, addMonths(addMonths(soon, 12), -12));

  // Nothing left to keep: counted from today.
  for (const ended of [{ status: "trial", trialEndsAt: past }, { status: "active", nextBillingDate: past }, { status: "cancelled", nextBillingDate: soon }, null]) {
    near((await setup(ended).pay()).nextBillingDate, addMonths(now, 12));
  }
  console.log("activate.check: all passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
