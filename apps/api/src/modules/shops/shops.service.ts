import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { PlatformSettingsService } from "../subscriptions/platform-settings.service";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { CreateShopDto } from "./dto/create-shop.dto";
import { UpdateShopDto } from "./dto/update-shop.dto";
import { offFeatures } from "./features";

const MESSAGE_KINDS = ["received", "ready", "delivered", "due"] as const;
import { Shop, ShopDocument } from "./schemas/shop.schema";

const LISTS = ["stockCategories", "stockUnits", "fabricNames"] as const;

/** Trimmed names without blanks or repeats (case ignored), in the order given. */
function uniqueNames(list: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const name = raw.trim();
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      out.push(name);
    }
  }
  return out;
}

@Injectable()
export class ShopsService {
  constructor(
    @InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>,
    private readonly settings: PlatformSettingsService,
    private readonly subscriptions: SubscriptionsService,
  ) {}

  async create(dto: CreateShopDto) {
    // Trial length is a platform setting (admin app → Settings).
    const { trialDays } = await this.settings.get();
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);
    return this.shopModel.create({
      ...dto,
      trialEndsAt,
      measurementLabels: ["Chest", "Shoulder", "Sleeve", "Collar", "Length", "Waist", "Hip", "Inseam"],
      clothTypes: ["Shirt", "Pant", "Panjabi"],
      clothTypeMeasurements: {
        Shirt: ["Chest", "Shoulder", "Sleeve", "Collar", "Length"],
        Pant: ["Waist", "Hip", "Inseam", "Length"],
        Panjabi: ["Chest", "Shoulder", "Sleeve", "Collar", "Length"],
      },
    });
  }

  /** All shops, each with its live subscription (the stored subscriptionStatus field is not kept up to date). */
  async list(): Promise<Array<Record<string, unknown>>> {
    const shops = (await this.shopModel.find().select("-signature").sort({ createdAt: -1 }).lean()) as Array<Record<string, unknown> & { _id: unknown }>;
    const subs = await this.subscriptions.summaryByShop(shops.map((shop) => String(shop._id)));
    return shops.map((shop) => {
      const subscription = subs.get(String(shop._id)) ?? null;
      return { ...shop, subscriptionStatus: subscription?.status ?? "inactive", subscription };
    });
  }

  findOne(id: string) {
    return this.shopModel.findById(id).lean();
  }

  update(
    id: string,
    payload: Partial<CreateShopDto> &
      Pick<UpdateShopDto, "messageTemplates" | "defaultDeliveryDays" | "features" | "facebookUrl" | "facebookMemo" | "signature" | (typeof LISTS)[number]>,
  ) {
    const { messageTemplates, features, ...rest } = payload;
    const update: Record<string, unknown> = { ...rest };
    if (features) update.features = offFeatures(features);
    for (const key of LISTS) if (rest[key]) update[key] = uniqueNames(rest[key]);
    if (messageTemplates) {
      // Keep only the kinds the shop has reworded; empty means "use the default".
      const pick = (texts: Partial<Record<(typeof MESSAGE_KINDS)[number], string>> = {}) => {
        const kept: Record<string, string> = {};
        for (const key of MESSAGE_KINDS) {
          const text = texts[key]?.trim();
          if (text) kept[key] = text;
        }
        return kept;
      };
      const kept: Record<string, string | Record<string, string>> = pick(messageTemplates);
      for (const lang of ["bn", "en"] as const) {
        const texts = pick(messageTemplates[lang]);
        if (Object.keys(texts).length) kept[lang] = texts;
      }
      update.messageTemplates = kept;
    }
    return this.shopModel.findByIdAndUpdate(id, update, { new: true }).lean();
  }
}
