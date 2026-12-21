import { BadRequestException, Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { UpdatePlatformSettingsDto } from "./dto/update-platform-settings.dto";
import {
  bkashCredentialsPresent,
  CustomerLimitSettings,
  CustomerPack,
  DEFAULT_CUSTOMER_LIMITS,
  DEFAULT_CUSTOMER_PACKS,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PLANS,
  normalizePlanCode,
  payableFor,
  Plan,
} from "./plans";
import { PlatformSettings, PlatformSettingsDocument } from "./schemas/platform-settings.schema";

export interface EffectivePlan extends Required<Plan> {
  active: boolean;
  /** Set by an admin; 0 means automatic (monthly price x months). */
  regularBdt: number;
}

export interface EffectiveSettings extends CustomerLimitSettings {
  plans: EffectivePlan[];
  customerPacks: CustomerPack[];
  trialDays: number;
  graceDays: number;
  bkashNumber: string;
  /** Dorjee support WhatsApp; empty when not set. */
  supportWhatsapp: string;
  cashoutPerThousand: number;
  manualPaymentEnabled: boolean;
  bkashOnlineEnabled: boolean;
  /** bkashOnlineEnabled and the server has bKash credentials. */
  bkashOnline: boolean;
  bkashCredentials: boolean;
  updatedAt?: Date;
  updatedBy?: string;
}

@Injectable()
export class PlatformSettingsService {
  constructor(
    @InjectModel(PlatformSettings.name) private readonly model: Model<PlatformSettingsDocument>,
  ) {}

  /** Saved settings merged over the defaults, so a missing field or plan never breaks billing. */
  async get(): Promise<EffectiveSettings> {
    const saved = await this.model.findOne({ key: "platform" }).lean();
    const plans: EffectivePlan[] = DEFAULT_PLANS.map((plan) => {
      const override = saved?.plans?.find((p) => p.code === plan.code);
      return {
        code: plan.code as string,
        months: plan.months as number,
        priceBdt: override?.priceBdt ?? plan.priceBdt,
        regularBdt: override?.regularBdt ?? 0,
        active: override?.active ?? true,
        customerLimit: override?.customerLimit ?? plan.customerLimit,
        appCustomerLimit: override?.appCustomerLimit ?? plan.appCustomerLimit,
      };
    });
    const bkashOnlineEnabled = saved?.bkashOnlineEnabled ?? true;
    return {
      plans,
      customerPacks: saved?.customerPacks ?? DEFAULT_CUSTOMER_PACKS,
      trialDays: saved?.trialDays ?? DEFAULT_PAYMENT_SETTINGS.trialDays,
      graceDays: saved?.graceDays ?? DEFAULT_PAYMENT_SETTINGS.graceDays,
      bkashNumber: saved?.bkashNumber || DEFAULT_PAYMENT_SETTINGS.bkashNumber,
      supportWhatsapp: saved?.supportWhatsapp ?? DEFAULT_PAYMENT_SETTINGS.supportWhatsapp,
      cashoutPerThousand: saved?.cashoutPerThousand ?? DEFAULT_PAYMENT_SETTINGS.cashoutPerThousand,
      manualPaymentEnabled: saved?.manualPaymentEnabled ?? true,
      bkashOnlineEnabled,
      bkashCredentials: bkashCredentialsPresent(),
      bkashOnline: bkashOnlineEnabled && bkashCredentialsPresent(),
      customerLimit: saved?.customerLimit ?? DEFAULT_CUSTOMER_LIMITS.customerLimit,
      appCustomerLimit: saved?.appCustomerLimit ?? DEFAULT_CUSTOMER_LIMITS.appCustomerLimit,
      trialCustomerLimit: saved?.trialCustomerLimit ?? DEFAULT_CUSTOMER_LIMITS.trialCustomerLimit,
      trialAppCustomerLimit: saved?.trialAppCustomerLimit ?? DEFAULT_CUSTOMER_LIMITS.trialAppCustomerLimit,
      updatedAt: (saved as { updatedAt?: Date } | null)?.updatedAt,
      updatedBy: saved?.updatedBy,
    };
  }

  async update(dto: UpdatePlatformSettingsDto, updatedBy: string) {
    const current = await this.get();
    const plans = current.plans.map((plan) => {
      const change = dto.plans?.find((p) => p.code === plan.code);
      return {
        code: plan.code,
        months: plan.months,
        priceBdt: change?.priceBdt ?? plan.priceBdt,
        regularBdt: change?.regularBdt ?? plan.regularBdt,
        active: change?.active ?? plan.active,
        customerLimit: change?.customerLimit ?? plan.customerLimit,
        appCustomerLimit: change?.appCustomerLimit ?? plan.appCustomerLimit,
      };
    });
    if (!plans.some((p) => p.active)) throw new BadRequestException("At least one plan must stay available");

    const manual = dto.manualPaymentEnabled ?? current.manualPaymentEnabled;
    const online = dto.bkashOnlineEnabled ?? current.bkashOnlineEnabled;
    if (!manual && !(online && current.bkashCredentials)) {
      throw new BadRequestException("Keep at least one way to pay turned on");
    }

    await this.model.findOneAndUpdate(
      { key: "platform" },
      {
        key: "platform",
        plans,
        customerPacks: dto.customerPacks ?? current.customerPacks,
        trialDays: dto.trialDays ?? current.trialDays,
        graceDays: dto.graceDays ?? current.graceDays,
        bkashNumber: dto.bkashNumber ?? current.bkashNumber,
        supportWhatsapp: dto.supportWhatsapp ?? current.supportWhatsapp,
        cashoutPerThousand: dto.cashoutPerThousand ?? current.cashoutPerThousand,
        manualPaymentEnabled: manual,
        bkashOnlineEnabled: online,
        customerLimit: dto.customerLimit ?? current.customerLimit,
        appCustomerLimit: dto.appCustomerLimit ?? current.appCustomerLimit,
        trialCustomerLimit: dto.trialCustomerLimit ?? current.trialCustomerLimit,
        trialAppCustomerLimit: dto.trialAppCustomerLimit ?? current.trialAppCustomerLimit,
        updatedBy,
      },
      { upsert: true, new: true },
    );
    return this.get();
  }

  /** Plans a shop can buy now, with the Send Money total (cash-out charge included). */
  async purchasablePlans() {
    const s = await this.get();
    // Unless an admin set one, a term's regular price is the monthly price for as many months, even while the monthly plan is hidden.
    const monthly = s.plans.find((p) => p.months === 1)?.priceBdt ?? 0;
    return s.plans.filter((p) => p.active).map(({ active: _active, ...plan }) => ({
      ...plan,
      regularBdt: Math.max(plan.priceBdt, plan.regularBdt || monthly * plan.months),
      ...payableFor(plan.priceBdt, s.cashoutPerThousand),
    }));
  }

  /** Customer packs on sale in the Market, smallest first, with the Send Money total. */
  async purchasablePacks() {
    const s = await this.get();
    return s.customerPacks
      .filter((p) => p.active)
      .sort((a, b) => a.qty - b.qty)
      .map(({ qty, priceBdt, regularBdt }) => ({
        qty,
        priceBdt,
        regularBdt: Math.max(priceBdt, regularBdt),
        ...payableFor(priceBdt, s.cashoutPerThousand),
      }));
  }

  /** The customer pack to charge for; packs off sale can't be bought. */
  async packForPurchase(qty: number) {
    const pack = (await this.get()).customerPacks.find((p) => p.qty === qty && p.active);
    if (!pack) throw new BadRequestException("This add-on is not available");
    return pack;
  }

  /** The plan to charge for a new payment; hidden plans can't be bought. */
  async planForPurchase(code: string | undefined | null): Promise<Plan> {
    const s = await this.get();
    const plan = s.plans.find((p) => p.code === normalizePlanCode(code));
    if (!plan || !plan.active) throw new BadRequestException("This plan is not available");
    return { code: plan.code, months: plan.months, priceBdt: plan.priceBdt };
  }
}
