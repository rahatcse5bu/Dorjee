import { SubscriptionStatus } from "@dorjee/types";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type ShopDocument = HydratedDocument<Shop>;

@Schema({ timestamps: true })
export class Shop {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true })
  ownerName!: string;

  // The shop's number (দোকান নাম্বার).
  @Prop({ required: true, trim: true })
  phone!: string;

  // The owner's own number (মালিক নাম্বার), shown on the customer's memo.
  @Prop({ trim: true })
  ownerPhone?: string;

  @Prop({ trim: true, lowercase: true })
  email?: string;

  @Prop({ trim: true })
  address?: string;

  @Prop({ default: "trial" })
  subscriptionStatus!: SubscriptionStatus;

  @Prop({ type: Date, default: null })
  trialEndsAt?: Date | null;

  @Prop({ type: [String], default: [] })
  measurementLabels!: string[];

  @Prop({ type: [String], default: [] })
  clothTypes!: string[];

  // Which measurement labels each cloth type uses, e.g. { Pant: ["Waist", "Hip"] }.
  // A cloth type without an entry uses every label.
  @Prop({ type: Object, default: {} })
  clothTypeMeasurements!: Record<string, string[]>;

  // Measurement labels answered yes/no instead of a number, e.g. ["Hata", "Button", "Koti"].
  // Their values are stored as booleans.
  @Prop({ type: [String], default: [] })
  booleanMeasurements!: string[];

  // The shop's own lists, edited in Settings. Missing means the app's defaults: built-in
  // keys ("fabric", "yard") the app translates; other entries are the shop's own words.
  // default: undefined keeps "never set" apart from an emptied fabric list.
  @Prop({ type: [String], default: undefined })
  stockCategories?: string[];

  @Prop({ type: [String], default: undefined })
  stockUnits?: string[];

  // Fabric names the order form suggests; an empty list suggests none.
  @Prop({ type: [String], default: undefined })
  fabricNames?: string[];

  // Owner overrides of the default role permissions; see permissions.constants.ts.
  // Admin overrides of the platform customer limits for this shop; null uses the platform value, 0 means no limit.
  @Prop({ type: Number, default: null })
  customerLimitOverride?: number | null;

  @Prop({ type: Number, default: null })
  appCustomerLimitOverride?: number | null;

  // Customers bought in the Dorjee Market (or given by an admin), on top of whichever limit applies.
  @Prop({ type: Number, default: 0 })
  extraCustomers?: number;

  // Backup download and restore are off until a Dorjee admin turns them on for this shop.
  @Prop({ type: Boolean, default: false })
  backupEnabled!: boolean;

  // The shop's own wording for customer messages, by kind: received, ready, delivered, due.
  // A missing or empty entry uses the app's default text.
  // { bn: {ready: "…"}, en: {…} }; top-level kinds are older one-language wording.
  @Prop({ type: Object, default: {} })
  messageTemplates!: Record<string, string | Record<string, string>>;

  // How many days from today a new order's delivery date starts at.
  @Prop({ type: Number, default: 7 })
  defaultDeliveryDays!: number;

  // The shop's Facebook page, and how the customer's memo shows it:
  // "off", "link" (the address only) or "qr" (QR code and address).
  @Prop({ trim: true })
  facebookUrl?: string;

  @Prop({ default: "off" })
  facebookMemo!: string;

  // How new orders get their number: "auto" (the next one) or "custom"
  // (typed on the order form; left empty, the next one).
  @Prop({ default: "auto" })
  orderNumbering!: string;

  // The owner's drawn signature for the customer's memo, as SVG path text; empty means none.
  @Prop()
  signature?: string;

  // Features switched off, see shops/features.ts: { reports: false, orderDiscount: false }.
  // The shop's own choice, and Dorjee's (which the shop can't undo). Missing means on.
  @Prop({ type: Object, default: {} })
  features!: Record<string, boolean>;

  @Prop({ type: Object, default: {} })
  adminFeatures!: Record<string, boolean>;

  @Prop({ type: Object, default: undefined })
  rolePermissions?: Record<string, Record<string, string>>;
}

export const ShopSchema = SchemaFactory.createForClass(Shop);
