import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

@Schema({ _id: false })
export class PlanSetting {
  @Prop({ required: true })
  code!: string;

  @Prop({ required: true })
  months!: number;

  @Prop({ required: true })
  priceBdt!: number;

  // Struck-through price shown beside priceBdt; 0 or missing means monthly price x months.
  @Prop()
  regularBdt?: number;

  // Hidden plans can't be bought; shops already on one keep it.
  @Prop({ default: true })
  active!: boolean;

  // Customer caps for shops on this plan; 0 means no limit.
  @Prop()
  customerLimit?: number;

  @Prop()
  appCustomerLimit?: number;
}

@Schema({ _id: false })
export class CustomerPackSetting {
  @Prop({ required: true })
  qty!: number;

  @Prop({ required: true })
  priceBdt!: number;

  @Prop({ default: 0 })
  regularBdt!: number;

  @Prop({ default: false })
  active!: boolean;
}

export type PlatformSettingsDocument = HydratedDocument<PlatformSettings>;

/** Platform-wide settings edited from the admin app. There is one document, key "platform". */
@Schema({ timestamps: true, collection: "platformsettings" })
export class PlatformSettings {
  @Prop({ required: true, unique: true, default: "platform" })
  key!: string;

  @Prop({ type: [SchemaFactory.createForClass(PlanSetting)], default: [] })
  plans!: PlanSetting[];

  // Missing means the suggested packs; an emptied list sells none.
  @Prop({ type: [SchemaFactory.createForClass(CustomerPackSetting)], default: undefined })
  customerPacks?: CustomerPackSetting[];

  /** Free trial length for newly registered shops. */
  @Prop({ default: 7 })
  trialDays!: number;

  /** Days a paid shop keeps working after its billing date before it is locked. */
  @Prop({ default: 0 })
  graceDays!: number;

  /** bKash personal number shops Send Money to (manual payments). */
  @Prop({ trim: true })
  bkashNumber!: string;

  /** WhatsApp number for Dorjee support, shown on the website; empty hides the button. */
  @Prop({ trim: true })
  supportWhatsapp?: string;

  @Prop({ default: 18.75 })
  cashoutPerThousand!: number;

  @Prop({ default: true })
  manualPaymentEnabled!: boolean;

  /** bKash checkout; also needs the BKASH_* credentials on the server. */
  @Prop({ default: true })
  bkashOnlineEnabled!: boolean;

  // Customer limits per shop; 0 means no limit. Admins can override them per shop.
  @Prop()
  customerLimit?: number;

  @Prop()
  appCustomerLimit?: number;

  @Prop()
  trialCustomerLimit?: number;

  @Prop()
  trialAppCustomerLimit?: number;

  @Prop()
  updatedBy?: string;
}

export const PlatformSettingsSchema = SchemaFactory.createForClass(PlatformSettings);
