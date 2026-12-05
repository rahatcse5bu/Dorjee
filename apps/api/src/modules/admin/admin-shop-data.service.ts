import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { FilterQuery, isValidObjectId, Model } from "mongoose";
import { Customer, CustomerDocument } from "../customers/schemas/customer.schema";
import { Material, MaterialDocument } from "../inventory/schemas/material.schema";
import { Order, OrderDocument } from "../orders/schemas/order.schema";
import { Shop, ShopDocument } from "../shops/schemas/shop.schema";
import { User, UserDocument } from "../users/schemas/user.schema";

const PAGE_SIZE = 25;

export interface PageQuery {
  search?: string;
  status?: string;
  page?: string;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pageNumber = (raw?: string) => Math.max(1, Math.floor(Number(raw) || 1));
const payable = (o: { amount?: number; discount?: number }) => Math.max((o.amount ?? 0) - (o.discount ?? 0), 0);
const dueOf = (o: { amount?: number; discount?: number; paidAmount?: number; status?: string }) =>
  o.status === "cancelled" ? 0 : Math.max(payable(o) - (o.paidAmount ?? 0), 0);

/**
 * Read-only view of one shop's own records (orders, customers, stock) for
 * Dorjee admins helping that shop. Nothing here changes data.
 */
@Injectable()
export class AdminShopDataService {
  constructor(
    @InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>,
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(Customer.name) private readonly customerModel: Model<CustomerDocument>,
    @InjectModel(Material.name) private readonly materialModel: Model<MaterialDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  private async assertShop(shopId: string) {
    if (!isValidObjectId(shopId) || !(await this.shopModel.exists({ _id: shopId }))) throw new NotFoundException("Shop not found");
  }

  private async customerNames(shopId: string, ids: string[]) {
    const valid = [...new Set(ids)].filter((id) => isValidObjectId(id));
    const customers = await this.customerModel.find({ shopId, _id: { $in: valid } }).select("name phone").lean();
    return new Map(customers.map((c) => [String(c._id), { name: c.name, phone: c.phone }]));
  }

  /** Orders, newest first. Search matches the order number or the customer's name or phone. */
  async orders(shopId: string, query: PageQuery): Promise<Record<string, unknown>> {
    await this.assertShop(shopId);
    const filter: FilterQuery<OrderDocument> = { shopId };
    if (query.status === "active") filter.status = { $in: ["draft", "confirmed", "in_tailoring", "ready"] };
    else if (query.status) filter.status = query.status;

    const search = query.search?.trim().replace(/^#/, "");
    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      const matching = await this.customerModel.find({ shopId, $or: [{ name: pattern }, { phone: pattern }] }).select("_id").lean();
      const or: FilterQuery<OrderDocument>[] = [{ customerId: { $in: matching.map((c) => String(c._id)) } }];
      if (/^\d+$/.test(search)) or.push({ orderNo: Number(search) });
      filter.$or = or;
    }

    const page = pageNumber(query.page);
    const [total, orders] = await Promise.all([
      this.orderModel.countDocuments(filter),
      this.orderModel
        .find(filter)
        .select("orderNo customerId status priority amount discount paidAmount deliveryDate createdAt orderItems.clothType orderItems.quantity clothType source")
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean(),
    ]);
    const names = await this.customerNames(shopId, orders.map((o) => o.customerId));
    return {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      items: orders.map((o) => ({
        ...o,
        customerName: names.get(o.customerId)?.name ?? null,
        customerPhone: names.get(o.customerId)?.phone ?? null,
        payable: payable(o),
        due: dueOf(o),
      })),
    };
  }

  /** One order in full: garments, measurements, payments and status history. */
  async order(shopId: string, orderId: string): Promise<Record<string, unknown>> {
    await this.assertShop(shopId);
    const order = isValidObjectId(orderId) ? await this.orderModel.findOne({ _id: orderId, shopId }).lean() : null;
    if (!order) throw new NotFoundException("Order not found");
    const customer = isValidObjectId(order.customerId)
      ? await this.customerModel.findOne({ _id: order.customerId, shopId }).select("name phone address").lean()
      : null;
    const staffIds = [order.assignedTo, ...(order.payments ?? []).map((p) => p.receivedBy)].filter((id): id is string => !!id && isValidObjectId(id));
    const staff = await this.userModel.find({ _id: { $in: staffIds }, shopId }).select("name email").lean();
    return {
      ...order,
      payable: payable(order),
      due: dueOf(order),
      customer,
      staff: Object.fromEntries(staff.map((s) => [String(s._id), s.name || s.email])),
    };
  }

  /** Customers, newest first, with how many orders each has and what they still owe. */
  async customers(shopId: string, query: PageQuery): Promise<Record<string, unknown>> {
    await this.assertShop(shopId);
    const filter: FilterQuery<CustomerDocument> = { shopId };
    const search = query.search?.trim();
    if (search) {
      const pattern = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: pattern }, { phone: pattern }];
    }
    const page = pageNumber(query.page);
    const [total, customers] = await Promise.all([
      this.customerModel.countDocuments(filter),
      this.customerModel
        .find(filter)
        .select("name phone address accountId createdAt")
        .sort({ createdAt: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean(),
    ]);
    const ids = customers.map((c) => String(c._id));
    const totals = await this.orderModel.aggregate<{ _id: string; orders: number; billed: number; due: number }>([
      { $match: { shopId, customerId: { $in: ids }, status: { $ne: "cancelled" } } },
      {
        $project: {
          customerId: 1,
          payable: { $max: [{ $subtract: ["$amount", { $ifNull: ["$discount", 0] }] }, 0] },
          paid: { $ifNull: ["$paidAmount", 0] },
        },
      },
      {
        $group: {
          _id: "$customerId",
          orders: { $sum: 1 },
          billed: { $sum: "$payable" },
          due: { $sum: { $max: [{ $subtract: ["$payable", "$paid"] }, 0] } },
        },
      },
    ]);
    const byCustomer = new Map(totals.map((t) => [t._id, t]));
    return {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      items: customers.map((c) => {
        const t = byCustomer.get(String(c._id));
        return { ...c, hasApp: !!c.accountId, accountId: undefined, orders: t?.orders ?? 0, billed: t?.billed ?? 0, due: t?.due ?? 0 };
      }),
    };
  }

  /** One customer with saved measurements and every order. */
  async customer(shopId: string, customerId: string): Promise<Record<string, unknown>> {
    await this.assertShop(shopId);
    const customer = isValidObjectId(customerId)
      ? await this.customerModel.findOne({ _id: customerId, shopId }).select("-appInviteHash").lean()
      : null;
    if (!customer) throw new NotFoundException("Customer not found");
    const orders = await this.orderModel
      .find({ shopId, customerId })
      .select("orderNo status priority amount discount paidAmount deliveryDate createdAt orderItems.clothType orderItems.quantity clothType")
      .sort({ createdAt: -1 })
      .lean();
    return {
      ...customer,
      hasApp: !!customer.accountId,
      accountId: undefined,
      orders: orders.map((o) => ({ ...o, payable: payable(o), due: dueOf(o) })),
    };
  }

  /** The shop's materials in stock. */
  async stock(shopId: string) {
    await this.assertShop(shopId);
    return this.materialModel.find({ shopId }).sort({ category: 1, name: 1 }).lean();
  }
}
