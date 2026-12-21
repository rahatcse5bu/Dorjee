import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { isValidObjectId, Model } from "mongoose";
import { CustomerLimitsService } from "../customers/customer-limits.service";
import { Customer, CustomerDocument } from "../customers/schemas/customer.schema";
import { UpdateShopLimitsDto } from "./dto/update-shop-limits.dto";
import { Order, OrderDocument } from "../orders/schemas/order.schema";
import { Payment, PaymentDocument } from "../payments/schemas/payment.schema";
import { offFeatures } from "../shops/features";
import { UpdateShopFeaturesDto } from "./dto/update-shop-features.dto";
import { Shop, ShopDocument } from "../shops/schemas/shop.schema";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { User, UserDocument } from "../users/schemas/user.schema";

@Injectable()
export class AdminService {
  constructor(
    @InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Customer.name) private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>,
    private readonly subscriptions: SubscriptionsService,
    private readonly limits: CustomerLimitsService,
  ) {}

  /** Sets or clears this shop's overrides of the platform customer limits. */
  async updateShopLimits(shopId: string, dto: UpdateShopLimitsDto) {
    if (!isValidObjectId(shopId)) throw new NotFoundException("Shop not found");
    const set: Record<string, number | null> = {};
    // undefined = not sent (leave as is); null = back to the platform setting.
    if (dto.customerLimit !== undefined) set.customerLimitOverride = dto.customerLimit;
    if (dto.appCustomerLimit !== undefined) set.appCustomerLimitOverride = dto.appCustomerLimit;
    if (dto.extraCustomers != null) set.extraCustomers = dto.extraCustomers;
    const updated = await this.shopModel.updateOne({ _id: shopId }, { $set: set });
    if (updated.matchedCount === 0) throw new NotFoundException("Shop not found");
    return this.limits.usage(shopId);
  }

  async shopExists(shopId: string) {
    return !!(await this.shopModel.exists({ _id: shopId }));
  }

  /** Turns backup download and restore on or off for one shop. */
  async updateShopBackup(shopId: string, enabled: boolean) {
    if (!isValidObjectId(shopId)) throw new NotFoundException("Shop not found");
    const updated = await this.shopModel.updateOne({ _id: shopId }, { $set: { backupEnabled: enabled } });
    if (updated.matchedCount === 0) throw new NotFoundException("Shop not found");
    return { backupEnabled: enabled };
  }

  /** Sets Dorjee's feature switches for a shop, and/or the shop's own ones. */
  async updateShopFeatures(shopId: string, dto: UpdateShopFeaturesDto) {
    if (!isValidObjectId(shopId)) throw new NotFoundException("Shop not found");
    const set: Record<string, unknown> = {};
    if (dto.adminFeatures) set.adminFeatures = offFeatures(dto.adminFeatures);
    if (dto.features) set.features = offFeatures(dto.features);
    const shop = await this.shopModel.findOneAndUpdate({ _id: shopId }, { $set: set }, { new: true }).select("features adminFeatures").lean();
    if (!shop) throw new NotFoundException("Shop not found");
    return { features: shop.features ?? {}, adminFeatures: shop.adminFeatures ?? {} };
  }

  /** The summary at the top of a shop's admin page; orders, customers and stock come from AdminShopDataService. */
  async shopOverview(shopId: string): Promise<Record<string, unknown>> {
    if (!isValidObjectId(shopId)) throw new NotFoundException("Shop not found");
    const shop = (await this.shopModel
      .findById(shopId)
      .select("name ownerName phone email address createdAt updatedAt clothTypes measurementLabels backupEnabled features adminFeatures")
      .lean()) as Record<string, unknown> | null;
    if (!shop) throw new NotFoundException("Shop not found");

    const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [subscription, access, users, payments, customers, orderStats, lastOrder] = await Promise.all([
      this.subscriptions.getByShopId(shopId),
      this.subscriptions.getAccess(shopId),
      this.userModel.find({ shopId }).select("email name phone role active createdAt").sort({ createdAt: 1 }).lean(),
      this.paymentModel
        .find({ shopId, status: { $in: ["pending", "approved", "rejected", "refunded"] } })
        .select("-refundLock -returnOrigin")
        .sort({ createdAt: -1 })
        .lean(),
      this.customerModel.countDocuments({ shopId }),
      this.orderModel.aggregate<{ _id: null; total: number; last30: number; delivered: number; revenue: number; collected: number }>([
        { $match: { shopId } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            last30: { $sum: { $cond: [{ $gte: ["$createdAt", since30] }, 1, 0] } },
            delivered: { $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] } },
            revenue: { $sum: { $subtract: ["$amount", { $ifNull: ["$discount", 0] }] } },
            collected: { $sum: { $ifNull: ["$paidAmount", 0] } },
          },
        },
      ]),
      this.orderModel.findOne({ shopId }).select("createdAt").sort({ createdAt: -1 }).lean(),
    ]);

    const stats = orderStats[0] ?? { total: 0, last30: 0, delivered: 0, revenue: 0, collected: 0 };
    const paidBdt = payments
      .filter((p) => p.status === "approved" || p.status === "refunded")
      .reduce((sum, p) => sum + (p.method === "bkash_online" ? p.amountBdt : (p.payableBdt ?? p.amountBdt)) - (p.refundedBdt ?? 0), 0);

    // Who made each hand-made subscription change, by name.
    const changers = [...new Set((subscription?.adminChanges ?? []).map((c) => c.by))].filter((id) => isValidObjectId(id));
    const admins = changers.length ? await this.userModel.find({ _id: { $in: changers } }).select("name email").lean() : [];

    return {
      shop,
      subscription,
      adminNames: Object.fromEntries(admins.map((a) => [String(a._id), a.name || a.email])),
      access,
      limits: await this.limits.usage(shopId),
      users,
      payments,
      stats: {
        customers,
        orders: stats.total,
        ordersLast30Days: stats.last30,
        delivered: stats.delivered,
        orderValueBdt: stats.revenue,
        collectedBdt: stats.collected,
        lastOrderAt: (lastOrder as { createdAt?: Date } | null)?.createdAt ?? null,
        subscriptionPaidBdt: Math.round(paidBdt * 100) / 100,
      },
    };
  }
}
