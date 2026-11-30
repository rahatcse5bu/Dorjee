import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export const DISCOUNT_TYPES = ["percent", "fixed"] as const;
export type DiscountType = (typeof DISCOUNT_TYPES)[number];

export type CouponDocument = HydratedDocument<Coupon>;

/**
 * A discount code for subscription payments, made by platform admins. It can be
 * open to every shop or limited to one, and to some plans.
 */
@Schema({ timestamps: true })
export class Coupon {
  // Stored upper-case; codes are matched case-insensitively.
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ required: true, enum: DISCOUNT_TYPES })
  discountType!: DiscountType;

  // Percent (1–100) or taka off.
  @Prop({ required: true, min: 0 })
  value!: number;

  // Only this shop may use it; null for any shop.
  @Prop({ type: String, default: null })
  shopId?: string | null;

  // Plans it applies to; empty for all plans.
  @Prop({ type: [String], default: [] })
  planCodes!: string[];

  // Total successful uses allowed across all shops; null for no limit.
  @Prop({ type: Number, default: null })
  maxUses?: number | null;

  // Successful uses allowed per shop.
  @Prop({ default: 1, min: 1 })
  perShopLimit!: number;

  @Prop({ type: Date, default: null })
  expiresAt?: Date | null;

  @Prop({ default: true })
  active!: boolean;

  // Admin's own note, e.g. who it was given to. Never shown to shops.
  @Prop({ trim: true })
  note?: string;

  // Successful (paid or free) redemptions.
  @Prop({ default: 0 })
  usedCount!: number;

  @Prop()
  createdBy?: string;
}

export const CouponSchema = SchemaFactory.createForClass(Coupon);
