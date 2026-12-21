import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, Model } from "mongoose";
import { Shop, ShopDocument } from "../shops/schemas/shop.schema";
import { addDays, addMonths, Plan } from "./plans";
import { PlatformSettingsService } from "./platform-settings.service";
import { AdminSubscriptionChange, Subscription, SubscriptionDocument } from "./schemas/subscription.schema";

const MAX_YEARS_AHEAD = 10;

@Injectable()
export class SubscriptionsService {
  constructor(
    @InjectModel(Subscription.name)
    private readonly subscriptionModel: Model<SubscriptionDocument>,
    private readonly settings: PlatformSettingsService,
    @InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>,
  ) {}

  /** Access plus the per-shop features the shop app shows or hides. */
  async getAppAccess(shopId: string) {
    const [access, shop] = await Promise.all([
      this.getAccess(shopId),
      isValidObjectId(shopId) ? this.shopModel.findById(shopId).select("backupEnabled").lean() : null,
    ]);
    return { ...access, backupEnabled: !!shop?.backupEnabled };
  }

  /** Adds Market customers to a shop's limit, or takes them back (negative) after a refund, never below 0. */
  async addExtraCustomers(shopId: string, qty: number) {
    await this.shopModel.updateOne({ _id: shopId }, [
      { $set: { extraCustomers: { $max: [0, { $add: [{ $ifNull: ["$extraCustomers", 0] }, qty] }] } } },
    ]);
  }

  upsertTrial(shopId: string, trialEndsAt: Date) {
    return this.subscriptionModel
      .findOneAndUpdate(
        { shopId },
        {
          shopId,
          status: "trial",
          trialEndsAt,
          nextBillingDate: trialEndsAt,
        },
        { upsert: true, new: true },
      )
      .lean();
  }

  /**
   * Returns the subscription with its effective status: a trial past its end
   * date reads as "expired", and an active plan past its billing date as
   * "past_due". Stored status is left untouched until a payment changes it.
   */
  async getByShopId(shopId: string) {
    const subscription = await this.subscriptionModel.findOne({ shopId }).lean();
    if (!subscription) return subscription;

    const now = Date.now();
    if (subscription.status === "trial" && subscription.trialEndsAt && subscription.trialEndsAt.getTime() < now) {
      return { ...subscription, status: "expired" as const };
    }
    if (subscription.status === "active" && subscription.nextBillingDate && subscription.nextBillingDate.getTime() < now) {
      return { ...subscription, status: "past_due" as const };
    }
    return subscription;
  }

  /**
   * Takes a refunded plan's months back off the shop's paid period. If nothing
   * paid is left, the subscription is cancelled (the shop is locked).
   */
  async revoke(shopId: string, months: number) {
    const current = await this.subscriptionModel.findOne({ shopId }).lean();
    if (!current || current.status !== "active" || !current.nextBillingDate) return current;
    const nextBillingDate = addMonths(current.nextBillingDate, -months);
    const status = nextBillingDate.getTime() > Date.now() ? "active" : "cancelled";
    return this.subscriptionModel
      .findOneAndUpdate({ shopId }, { nextBillingDate, status }, { new: true })
      .lean();
  }

  /**
   * Live subscription per shop for the admin app, keyed by shopId. Status is the
   * effective one, with "grace" for a paid shop past its billing date but still
   * inside the platform's grace days.
   */
  async summaryByShop(shopIds: string[]) {
    const [subscriptions, { graceDays }] = await Promise.all([
      this.subscriptionModel.find({ shopId: { $in: shopIds } }).lean(),
      this.settings.get(),
    ]);
    const now = Date.now();
    const result = new Map<string, { status: string; planCode: string; trialEndsAt: Date | null; nextBillingDate: Date | null; graceEndsAt: Date | null }>();
    for (const sub of subscriptions) {
      let status: string = sub.status;
      let graceEndsAt: Date | null = null;
      if (status === "trial" && sub.trialEndsAt && sub.trialEndsAt.getTime() < now) status = "expired";
      if (status === "active" && sub.nextBillingDate && sub.nextBillingDate.getTime() < now) {
        graceEndsAt = graceDays > 0 ? addDays(sub.nextBillingDate, graceDays) : null;
        status = graceEndsAt && graceEndsAt.getTime() > now ? "grace" : "past_due";
      }
      result.set(sub.shopId, {
        status,
        planCode: sub.planCode,
        trialEndsAt: sub.trialEndsAt ?? null,
        nextBillingDate: sub.nextBillingDate ?? null,
        graceEndsAt,
      });
    }
    return result;
  }

  /**
   * Whether the shop may use the app: during an unexpired trial, a paid period,
   * or the grace days (platform setting) after a paid period ends. Shops with no
   * subscription record are locked too.
   */
  async getAccess(shopId: string) {
    const subscription = await this.getByShopId(shopId);
    const status = subscription?.status ?? "inactive";
    let graceEndsAt: Date | null = null;
    if (status === "past_due" && subscription?.nextBillingDate) {
      const { graceDays } = await this.settings.get();
      if (graceDays > 0) graceEndsAt = addDays(subscription.nextBillingDate, graceDays);
    }
    const inGrace = !!graceEndsAt && graceEndsAt.getTime() > Date.now();
    return {
      locked: status !== "trial" && status !== "active" && !inGrace,
      status,
      planCode: subscription?.planCode ?? null,
      trialEndsAt: subscription?.trialEndsAt ?? null,
      nextBillingDate: subscription?.nextBillingDate ?? null,
      graceEndsAt: inGrace ? graceEndsAt : null,
    };
  }

  // ------------------------------------------------------------ admin changes

  /**
   * The period an admin change works on: a trial stays a trial; anything else
   * (active, past due, cancelled, no record) is treated as a paid period.
   */
  private async adminCurrent(shopId: string) {
    const current = await this.subscriptionModel.findOne({ shopId }).lean();
    const kind: "trial" | "active" = current?.status === "trial" ? "trial" : "active";
    const endsAt = (kind === "trial" ? current?.trialEndsAt : current?.nextBillingDate) ?? null;
    return { current, kind, endsAt };
  }

  private async adminWrite(
    shopId: string,
    set: Partial<Subscription>,
    change: Omit<AdminSubscriptionChange, "at">,
  ) {
    await this.subscriptionModel.updateOne(
      { shopId },
      { $set: set, $push: { adminChanges: { $each: [{ ...change, at: new Date() }], $slice: -100 } } },
      { upsert: true },
    );
    return this.getByShopId(shopId);
  }

  private static assertEnd(end: Date) {
    if (end.getTime() <= Date.now()) throw new BadRequestException("The new end date must be in the future");
    const limit = new Date();
    limit.setFullYear(limit.getFullYear() + MAX_YEARS_AHEAD);
    if (end > limit) throw new BadRequestException(`The end date can be at most ${MAX_YEARS_AHEAD} years ahead`);
  }

  /** Writes a new end date, keeping a trial a trial and turning anything else into an active period. */
  private periodFields(kind: "trial" | "active", end: Date): Partial<Subscription> {
    return kind === "trial"
      ? { status: "trial", trialEndsAt: end, nextBillingDate: end }
      : { status: "active", nextBillingDate: end, trialEndsAt: null };
  }

  /** Adds days or months to the current period, counted from today if it has already ended. */
  async adminExtend(shopId: string, amount: number, unit: "days" | "months", by: string, note?: string) {
    const { current, kind, endsAt } = await this.adminCurrent(shopId);
    const now = new Date();
    const from = endsAt && endsAt > now ? endsAt : now;
    const end = unit === "months" ? addMonths(from, amount) : addDays(from, amount);
    SubscriptionsService.assertEnd(end);
    return this.adminWrite(shopId, this.periodFields(kind, end), {
      action: "extend",
      by,
      note: note?.trim() || `+${amount} ${unit}`,
      fromStatus: current?.status ?? "inactive",
      toStatus: kind,
      fromEndsAt: endsAt,
      toEndsAt: end,
    });
  }

  /** Sets the exact end of the current period (earlier or later). */
  async adminSetEnd(shopId: string, endsAt: Date, by: string, note?: string) {
    SubscriptionsService.assertEnd(endsAt);
    const { current, kind, endsAt: before } = await this.adminCurrent(shopId);
    return this.adminWrite(shopId, this.periodFields(kind, endsAt), {
      action: "set_end",
      by,
      note: note?.trim() || undefined,
      fromStatus: current?.status ?? "inactive",
      toStatus: kind,
      fromEndsAt: before,
      toEndsAt: endsAt,
    });
  }

  /** Ends access now: the shop is locked until it pays or an admin extends it. */
  async adminRevoke(shopId: string, by: string, note?: string) {
    const { current, endsAt } = await this.adminCurrent(shopId);
    if (!current) throw new BadRequestException("This shop has no subscription to revoke");
    const now = new Date();
    return this.adminWrite(
      shopId,
      { status: "cancelled", nextBillingDate: now, trialEndsAt: null },
      { action: "revoke", by, note: note?.trim() || undefined, fromStatus: current.status, toStatus: "cancelled", fromEndsAt: endsAt, toEndsAt: now },
    );
  }

  /**
   * Activates a paid plan. Time still left on an active subscription or a free
   * trial is kept: the plan's months are added to its end, otherwise to today.
   */
  async activate(shopId: string, plan: Plan) {
    const current = await this.subscriptionModel.findOne({ shopId }).lean();
    const now = new Date();
    const endsAt = current?.status === "active" ? current.nextBillingDate : current?.status === "trial" ? current.trialEndsAt : null;
    const from = endsAt && endsAt > now ? endsAt : now;
    return this.subscriptionModel
      .findOneAndUpdate(
        { shopId },
        {
          status: "active",
          planCode: plan.code,
          amountBdt: plan.priceBdt,
          months: plan.months,
          nextBillingDate: addMonths(from, plan.months),
          trialEndsAt: null,
        },
        { new: true, upsert: true },
      )
      .lean();
  }
}
