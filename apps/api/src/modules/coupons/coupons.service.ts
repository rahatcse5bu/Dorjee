import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, Model } from "mongoose";
import { Payment, PaymentDocument } from "../payments/schemas/payment.schema";
import { Shop, ShopDocument } from "../shops/schemas/shop.schema";
import { PlatformSettingsService } from "../subscriptions/platform-settings.service";
import { payableFor, Plan } from "../subscriptions/plans";
import { Coupon, CouponDocument } from "./coupon.schema";
import { CreateCouponDto, UpdateCouponDto } from "./dto/coupon.dto";

/** Payments that count against a coupon's per-shop limit: paid, or waiting for review. */
const HOLDING_STATUSES = ["pending", "processing", "approved"];

export interface CouponPrice {
  code: string;
  discountBdt: number;
  finalBdt: number;
}

@Injectable()
export class CouponsService {
  constructor(
    @InjectModel(Coupon.name) private readonly couponModel: Model<CouponDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>,
    private readonly settings: PlatformSettingsService,
  ) {}

  private static clean(code: string) {
    return code.trim().toUpperCase();
  }

  /** The coupon, if this shop may use it now; otherwise a message the shop can read. */
  private async usable(shopId: string, rawCode: string) {
    const code = CouponsService.clean(rawCode);
    const coupon = code ? await this.couponModel.findOne({ code }).lean() : null;
    // A coupon meant for another shop reads as unknown, so codes can't be probed.
    if (!coupon || !coupon.active || (coupon.shopId && coupon.shopId !== shopId)) {
      throw new BadRequestException("This coupon code isn't valid.");
    }
    if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException("This coupon has expired.");
    }
    if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
      throw new BadRequestException("This coupon has been used up.");
    }
    const shopUses = await this.paymentModel.countDocuments({ shopId, couponCode: code, status: { $in: HOLDING_STATUSES } });
    if (shopUses >= (coupon.perShopLimit ?? 1)) {
      throw new BadRequestException("You have already used this coupon.");
    }
    return coupon;
  }

  private static applies(coupon: Pick<Coupon, "planCodes">, planCode: string) {
    return !coupon.planCodes?.length || coupon.planCodes.includes(planCode);
  }

  /** Whole-taka discount, never more than the price. */
  private static discount(coupon: Pick<Coupon, "discountType" | "value">, priceBdt: number) {
    const off = coupon.discountType === "percent" ? Math.round((priceBdt * Math.min(coupon.value, 100)) / 100) : Math.round(coupon.value);
    return Math.max(0, Math.min(off, priceBdt));
  }

  /** What every plan costs with this coupon, for the shop's subscription page. */
  async quote(shopId: string, rawCode: string) {
    const coupon = await this.usable(shopId, rawCode);
    const s = await this.settings.get();
    const plans = s.plans
      .filter((p) => p.active)
      .map((plan) => {
        const applicable = CouponsService.applies(coupon, plan.code);
        const discountBdt = applicable ? CouponsService.discount(coupon, plan.priceBdt) : 0;
        const finalBdt = plan.priceBdt - discountBdt;
        return {
          code: plan.code,
          months: plan.months,
          priceBdt: plan.priceBdt,
          applicable,
          discountBdt,
          finalBdt,
          ...payableFor(finalBdt, s.cashoutPerThousand),
        };
      });
    if (!plans.some((p) => p.applicable)) throw new BadRequestException("This coupon doesn't apply to any plan right now.");
    return { code: coupon.code, discountType: coupon.discountType, value: coupon.value, plans };
  }

  /** The discounted price of one plan; checks every rule again at payment time. */
  async priceFor(shopId: string, rawCode: string, plan: Plan): Promise<CouponPrice> {
    const coupon = await this.usable(shopId, rawCode);
    if (!CouponsService.applies(coupon, plan.code)) throw new BadRequestException("This coupon doesn't apply to this plan.");
    const discountBdt = CouponsService.discount(coupon, plan.priceBdt);
    return { code: coupon.code, discountBdt, finalBdt: plan.priceBdt - discountBdt };
  }

  /** Counts a successful payment (or free activation) made with the coupon. */
  async recordUse(code: string | null | undefined) {
    if (!code) return;
    await this.couponModel.updateOne({ code }, { $inc: { usedCount: 1 } });
  }

  // ------------------------------------------------------------------ admin

  async list(): Promise<Array<Record<string, unknown>>> {
    const coupons = await this.couponModel.find().sort({ createdAt: -1 }).lean();
    const shopIds = [...new Set(coupons.map((c) => c.shopId).filter((id): id is string => !!id && isValidObjectId(id)))];
    const shops = await this.shopModel.find({ _id: { $in: shopIds } }).select("name").lean();
    const names = new Map(shops.map((s) => [String(s._id), s.name]));
    return coupons.map((c) => ({ ...c, shopName: c.shopId ? names.get(c.shopId) ?? null : null }));
  }

  private async assertShop(shopId: string | null | undefined) {
    if (shopId && !(await this.shopModel.exists({ _id: shopId }))) throw new BadRequestException("That shop doesn't exist");
  }

  private static assertValue(type: string, value: number) {
    if (type === "percent" && value > 100) throw new BadRequestException("A percent discount can be at most 100");
  }

  async create(dto: CreateCouponDto, createdBy: string) {
    CouponsService.assertValue(dto.discountType, dto.value);
    await this.assertShop(dto.shopId);
    try {
      const coupon = await this.couponModel.create({
        code: CouponsService.clean(dto.code),
        discountType: dto.discountType,
        value: dto.value,
        shopId: dto.shopId || null,
        planCodes: dto.planCodes ?? [],
        maxUses: dto.maxUses ?? null,
        perShopLimit: dto.perShopLimit ?? 1,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        active: dto.active ?? true,
        note: dto.note?.trim() || undefined,
        createdBy,
      });
      return coupon.toObject();
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw new BadRequestException("A coupon with this code already exists");
      throw err;
    }
  }

  async update(id: string, dto: UpdateCouponDto) {
    const coupon = isValidObjectId(id) ? await this.couponModel.findById(id) : null;
    if (!coupon) throw new NotFoundException("Coupon not found");
    // undefined = not sent; null clears shop, limit and expiry.
    if (dto.discountType !== undefined) coupon.discountType = dto.discountType as Coupon["discountType"];
    if (dto.value !== undefined) coupon.value = dto.value;
    CouponsService.assertValue(coupon.discountType, coupon.value);
    if (dto.shopId !== undefined) {
      await this.assertShop(dto.shopId);
      coupon.shopId = dto.shopId || null;
    }
    if (dto.planCodes !== undefined) coupon.planCodes = dto.planCodes;
    if (dto.maxUses !== undefined) coupon.maxUses = dto.maxUses;
    if (dto.perShopLimit !== undefined) coupon.perShopLimit = dto.perShopLimit;
    if (dto.expiresAt !== undefined) coupon.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (dto.active !== undefined) coupon.active = dto.active;
    if (dto.note !== undefined) coupon.note = dto.note.trim() || undefined;
    await coupon.save();
    return coupon.toObject();
  }

  /** A used coupon is kept for the payment history; it can be turned off instead. */
  async remove(id: string) {
    const coupon = isValidObjectId(id) ? await this.couponModel.findById(id).lean() : null;
    if (!coupon) throw new NotFoundException("Coupon not found");
    if (coupon.usedCount > 0) throw new BadRequestException("This coupon has been used. Turn it off instead of deleting it.");
    await this.couponModel.deleteOne({ _id: id });
    return { success: true };
  }
}
