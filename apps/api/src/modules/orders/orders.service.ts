import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { randomBytes } from "crypto";
import { InjectModel } from "@nestjs/mongoose";
import { FilterQuery, isValidObjectId, Model } from "mongoose";
import { AddPaymentDto } from "./dto/add-payment.dto";
import { NotificationsService } from "../notifications/notifications.service";
import { UsersService } from "../users/users.service";
import { CreateOrderDto } from "./dto/create-order.dto";
import { OrderNumberingDto } from "./dto/order-numbering.dto";
import { UpdateOrderDto } from "./dto/update-order.dto";
import { OrderCounter, OrderCounterDocument } from "./schemas/order-counter.schema";
import { Order, OrderDocument } from "./schemas/order.schema";
import { Customer, CustomerDocument } from "../customers/schemas/customer.schema";
import { Shop, ShopDocument } from "../shops/schemas/shop.schema";

export interface ListOrdersFilter {
  customerId?: string;
  assignedTo?: string;
  status?: string;
}

@Injectable()
export class OrdersService {
  constructor(
    @InjectModel(Order.name) private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderCounter.name)
    private readonly counterModel: Model<OrderCounterDocument>,
    private readonly usersService: UsersService,
    private readonly notificationsService: NotificationsService,
    @InjectModel(Shop.name) private readonly shopModel: Model<ShopDocument>,
    @InjectModel(Customer.name) private readonly customerModel: Model<CustomerDocument>,
  ) {}

  /** Orders can be assigned to any active member of the same shop, whatever their role. */
  private async assertAssignable(shopId: string, userId?: string | null) {
    if (!userId) return;
    const member = await this.usersService.findInShop(shopId, userId);
    if (!member || member.active === false) {
      throw new BadRequestException("Orders can only be assigned to an active member of this shop");
    }
  }

  private normalizeOrderItems(
    orderItems?: Array<{
      clothType?: string;
      price?: number;
      makingCharge?: number;
      fabricPrice?: number;
      fabricQty?: number;
      fabricRate?: number;
      quantity?: number;
      measurements?: Record<string, string | number | boolean>;
      measurementType?: string;
      fabricSource?: string;
      fabric?: string;
      color?: string;
      colorHex?: string;
      styleNotes?: string;
    }>,
  ) {
    const round2 = (n: number) => Math.round(n * 100) / 100;
    return (orderItems ?? [])
      .filter((item) => item.clothType && (typeof item.price === "number" || typeof item.makingCharge === "number"))
      .map((item) => {
        // With a making charge / fabric split, the server works out the price
        // so the parts and the total can never disagree.
        const split = typeof item.makingCharge === "number" || typeof item.fabricPrice === "number" || typeof item.fabricQty === "number";
        const hasLength = typeof item.fabricQty === "number" && typeof item.fabricRate === "number" && item.fabricQty > 0;
        const fabricPrice = hasLength ? round2(item.fabricQty! * item.fabricRate!) : round2(item.fabricPrice ?? 0);
        const makingCharge = round2(item.makingCharge ?? 0);
        return {
          ...item,
          ...(split
            ? {
                makingCharge,
                fabricPrice,
                fabricQty: hasLength ? item.fabricQty : undefined,
                fabricRate: hasLength ? item.fabricRate : undefined,
                price: round2(makingCharge + fabricPrice),
              }
            : { price: item.price as number, makingCharge: undefined, fabricPrice: undefined, fabricQty: undefined, fabricRate: undefined }),
        };
      })
      .map((item) => ({
        clothType: item.clothType as string,
        price: item.price,
        makingCharge: item.makingCharge,
        fabricPrice: item.fabricPrice,
        fabricQty: item.fabricQty,
        fabricRate: item.fabricRate,
        quantity: item.quantity ?? 1,
        measurements: item.measurements ?? {},
        measurementType: item.measurementType || undefined,
        fabricSource: item.fabricSource || undefined,
        fabric: item.fabric?.trim() || undefined,
        color: item.color?.trim() || undefined,
        colorHex: item.colorHex || undefined,
        styleNotes: item.styleNotes?.trim() || undefined,
      }));
  }

  private totalAmount(
    items: Array<{
      price: number;
      quantity: number;
    }>,
  ) {
    return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }

  private async nextOrderNo(shopId: string) {
    const counter = await this.counterModel
      .findOneAndUpdate({ shopId }, { $inc: { seq: 1 } }, { upsert: true, new: true })
      .lean();
    return counter.seq;
  }

  /** The highest number any of the shop's orders has, 0 with none. */
  private async highestOrderNo(shopId: string) {
    const top = await this.orderModel.findOne({ shopId, orderNo: { $ne: null } }).sort({ orderNo: -1 }).select("orderNo").lean();
    return top?.orderNo ?? 0;
  }

  /** A number the shop typed: it must be free, and the automatic count moves past it. */
  private async takeOrderNo(shopId: string, orderNo: number) {
    // shortcut: two orders saved at the same moment with the same typed number can both pass; add a unique index if that happens.
    if (await this.orderModel.exists({ shopId, orderNo })) {
      throw new ConflictException(`Order number ${orderNo} is already used`);
    }
    await this.counterModel.updateOne({ shopId }, { $max: { seq: orderNo } }, { upsert: true });
    return orderNo;
  }

  /** How the shop numbers orders, the number the next one gets, and the lowest it may be set to. */
  async numbering(shopId: string) {
    await this.backfillOrderNumbers(shopId);
    const [shop, counter, highest] = await Promise.all([
      this.shopModel.findById(shopId).select("orderNumbering").lean(),
      this.counterModel.findOne({ shopId }).lean(),
      this.highestOrderNo(shopId),
    ]);
    return { mode: shop?.orderNumbering === "custom" ? "custom" : "auto", next: (counter?.seq ?? 0) + 1, lowest: highest + 1 };
  }

  async setNumbering(shopId: string, dto: OrderNumberingDto) {
    if (dto.next !== undefined) {
      await this.backfillOrderNumbers(shopId);
      const highest = await this.highestOrderNo(shopId);
      if (dto.next <= highest) {
        throw new BadRequestException(`The next order number must be more than ${highest}, the highest one in use`);
      }
      await this.counterModel.updateOne({ shopId }, { $set: { seq: dto.next - 1 } }, { upsert: true });
    }
    if (dto.mode) await this.shopModel.updateOne({ _id: shopId }, { $set: { orderNumbering: dto.mode } });
    return this.numbering(shopId);
  }

  // Orders created before order numbers existed get numbered oldest-first.
  private async backfillOrderNumbers(shopId: string) {
    const unnumbered = await this.orderModel
      .find({ shopId, orderNo: { $exists: false } })
      .sort({ createdAt: 1 })
      .select("_id")
      .lean();

    for (const order of unnumbered) {
      const orderNo = await this.nextOrderNo(shopId);
      await this.orderModel.updateOne(
        { _id: order._id, orderNo: { $exists: false } },
        { $set: { orderNo } },
      );
    }
  }

  private async findDocument(shopId: string, orderId: string) {
    if (!isValidObjectId(orderId)) {
      throw new NotFoundException("Order not found");
    }
    const order = await this.orderModel.findOne({ _id: orderId, shopId });
    if (!order) {
      throw new NotFoundException("Order not found");
    }
    return order;
  }

  private assertDiscountFits(amount: number, discount: number) {
    if (discount > amount) {
      throw new BadRequestException("Discount cannot be more than the order total");
    }
  }

  async create(shopId: string, payload: CreateOrderDto, userId?: string) {
    const normalizedItems = this.normalizeOrderItems(payload.orderItems);
    const computedAmount =
      normalizedItems.length > 0 ? this.totalAmount(normalizedItems) : payload.amount;
    const discount = payload.discount ?? 0;
    this.assertDiscountFits(computedAmount, discount);

    const advance = payload.advance ?? 0;
    if (advance > computedAmount - discount) {
      throw new BadRequestException("Advance cannot be more than the payable amount");
    }

    await this.assertAssignable(shopId, payload.assignedTo);
    await this.backfillOrderNumbers(shopId);
    const { advance: _advance, advanceMethod, orderNo: typedNo, ...orderFields } = payload;
    // A typed number counts only while the shop numbers orders itself.
    const custom = typedNo !== undefined && (await this.shopModel.exists({ _id: shopId, orderNumbering: "custom" }));
    const orderNo = custom ? await this.takeOrderNo(shopId, typedNo) : await this.nextOrderNo(shopId);
    const status = payload.status ?? "draft";

    const order = await this.orderModel.create({
      ...orderFields,
      shopId,
      orderNo,
      orderItems: normalizedItems,
      clothType: normalizedItems[0]?.clothType ?? payload.clothType,
      measurements: normalizedItems[0]?.measurements ?? payload.measurements ?? {},
      amount: computedAmount,
      discount,
      paidAmount: advance,
      payments:
        advance > 0
          ? [{ amount: advance, method: advanceMethod ?? "cash", note: "Advance", receivedBy: userId ?? null }]
          : [],
      status,
      statusHistory: [{ status, by: userId ?? null }],
      deliveryDate: payload.deliveryDate ? new Date(payload.deliveryDate) : null,
      assignedTo: payload.assignedTo || null,
    });
    await this.notificationsService.orderAssignmentChanged(shopId, order, null, order.assignedTo, userId);
    return order;
  }

  /**
   * An order request a customer placed from the customer app. It starts as a
   * draft so the shop can check the price and date before confirming it.
   */
  async createFromCustomer(
    shopId: string,
    customer: { _id: unknown; name: string },
    items: Array<{
      clothType: string;
      price: number;
      makingCharge?: number;
      quantity: number;
      measurements: Record<string, string | number | boolean>;
      fabricSource?: string;
      fabric?: string;
      color?: string;
      styleNotes?: string;
    }>,
    extra: { customerNote?: string; deliveryDate?: Date | null },
  ) {
    await this.backfillOrderNumbers(shopId);
    const orderNo = await this.nextOrderNo(shopId);
    const normalizedItems = this.normalizeOrderItems(items);
    const order = await this.orderModel.create({
      shopId,
      orderNo,
      customerId: String(customer._id),
      orderItems: normalizedItems,
      clothType: normalizedItems[0].clothType,
      measurements: normalizedItems[0].measurements,
      amount: this.totalAmount(normalizedItems),
      discount: 0,
      paidAmount: 0,
      payments: [],
      status: "draft",
      statusHistory: [{ status: "draft", by: null }],
      deliveryDate: extra.deliveryDate ?? null,
      assignedTo: null,
      source: "customer",
      customerNote: extra.customerNote || undefined,
    });
    await this.notificationsService.customerOrderEvent(shopId, order, customer.name, "customer_order");
    return order.toObject();
  }

  /** A customer withdraws their own request; only while the shop hasn't confirmed it. */
  async cancelFromCustomer(shopId: string, orderId: string, customer: { _id: unknown; name: string }) {
    const order = await this.orderModel
      .findOneAndUpdate(
        { _id: orderId, shopId, customerId: String(customer._id), source: "customer", status: "draft" },
        { $set: { status: "cancelled" }, $push: { statusHistory: { status: "cancelled", at: new Date(), by: null } } },
        { new: true },
      )
      .lean();
    if (!order) {
      throw new BadRequestException("This order can no longer be cancelled. Please contact the shop.");
    }
    await this.notificationsService.customerOrderEvent(shopId, order, customer.name, "customer_order_cancelled");
    return order;
  }

  /**
   * The order's tracking code for the memo QR, made on first use. 128 random
   * bits, so codes can't be guessed from one another.
   */
  async trackToken(shopId: string, orderId: string) {
    const order = await this.findDocument(shopId, orderId);
    if (order.trackToken) return { token: order.trackToken };
    const token = randomBytes(16).toString("base64url");
    // Only set if still missing, so two memos printed at once share one code.
    const updated = await this.orderModel
      .findOneAndUpdate({ _id: order._id, trackToken: { $exists: false } }, { $set: { trackToken: token } }, { new: true })
      .lean();
    return { token: updated?.trackToken ?? (await this.findDocument(shopId, orderId)).trackToken! };
  }

  /**
   * What the public tracking page shows: progress, garments and the bill. No
   * measurements, customer phone, staff or internal notes.
   */
  async publicStatus(token: string) {
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) throw new NotFoundException("Order not found");
    const order = await this.orderModel.findOne({ trackToken: token }).lean();
    if (!order) throw new NotFoundException("Order not found");
    const [shop, customer] = await Promise.all([
      this.shopModel.findById(order.shopId).select("name phone ownerPhone address").lean(),
      isValidObjectId(order.customerId) ? this.customerModel.findById(order.customerId).select("name").lean() : null,
    ]);
    const items = order.orderItems?.length
      ? order.orderItems
      : [{ clothType: order.clothType, quantity: 1 }];
    const payable = Math.max((order.amount ?? 0) - (order.discount ?? 0), 0);
    return {
      shop: shop ? { name: shop.name, phone: shop.phone, ownerPhone: shop.ownerPhone ?? null, address: shop.address ?? null } : null,
      orderNo: order.orderNo ?? null,
      customerName: customer?.name ?? null,
      status: order.status,
      priority: order.priority ?? "normal",
      statusHistory: (order.statusHistory ?? []).map((h) => ({ status: h.status, at: h.at })),
      items: items.map((item) => ({ clothType: item.clothType, quantity: item.quantity ?? 1 })),
      payable,
      paidAmount: order.paidAmount ?? 0,
      due: order.status === "cancelled" ? 0 : Math.max(payable - (order.paidAmount ?? 0), 0),
      deliveryDate: order.deliveryDate ?? null,
      createdAt: (order as { createdAt?: Date }).createdAt ?? null,
      updatedAt: (order as { updatedAt?: Date }).updatedAt ?? null,
    };
  }

  async list(shopId: string, filter: ListOrdersFilter = {}) {
    await this.backfillOrderNumbers(shopId);

    const query: FilterQuery<OrderDocument> = { shopId };
    if (filter.customerId) query.customerId = filter.customerId;
    if (filter.assignedTo) query.assignedTo = filter.assignedTo;
    if (filter.status) query.status = filter.status;

    return this.orderModel.find(query).sort({ createdAt: -1 }).lean();
  }

  async findOne(shopId: string, orderId: string) {
    await this.backfillOrderNumbers(shopId);
    const order = await this.findDocument(shopId, orderId);
    return order.toObject();
  }

  async update(shopId: string, orderId: string, payload: UpdateOrderDto, userId?: string) {
    const order = await this.findDocument(shopId, orderId);

    if (payload.orderItems) {
      const normalizedItems = this.normalizeOrderItems(payload.orderItems);
      if (normalizedItems.length === 0) {
        throw new BadRequestException("An order needs at least one item");
      }
      order.orderItems = normalizedItems;
      order.amount = this.totalAmount(normalizedItems);
      order.clothType = normalizedItems[0].clothType;
      order.measurements = normalizedItems[0].measurements;
    } else if (payload.amount !== undefined) {
      order.amount = payload.amount;
    }

    if (payload.discount !== undefined) order.discount = payload.discount;
    if (payload.priority !== undefined) order.priority = payload.priority;
    this.assertDiscountFits(order.amount, order.discount);

    if (payload.status && payload.status !== order.status) {
      order.status = payload.status;
      order.statusHistory.push({ status: payload.status, at: new Date(), by: userId ?? null });
    }

    if (payload.customerId !== undefined) order.customerId = payload.customerId;
    if (payload.clothType !== undefined && !payload.orderItems) order.clothType = payload.clothType;
    if (payload.measurements !== undefined && !payload.orderItems) {
      order.measurements = payload.measurements;
    }
    if (payload.deliveryDate !== undefined) {
      order.deliveryDate = payload.deliveryDate ? new Date(payload.deliveryDate) : undefined;
    }
    const previousAssignee = order.assignedTo ?? null;
    if (payload.assignedTo !== undefined && payload.assignedTo !== order.assignedTo) {
      await this.assertAssignable(shopId, payload.assignedTo);
      order.assignedTo = payload.assignedTo || null;
    }
    if (payload.notes !== undefined) order.notes = payload.notes;

    order.markModified("measurements");
    await order.save();
    await this.notificationsService.orderAssignmentChanged(shopId, order, previousAssignee, order.assignedTo, userId);
    return order.toObject();
  }

  async addPayment(shopId: string, orderId: string, payload: AddPaymentDto, userId?: string) {
    const order = await this.findDocument(shopId, orderId);
    const due = order.amount - (order.discount ?? 0) - (order.paidAmount ?? 0);
    if (payload.amount > due) {
      throw new BadRequestException(`Payment is more than the due amount (৳${Math.max(due, 0)})`);
    }

    order.payments.push({
      amount: payload.amount,
      method: payload.method,
      note: payload.note,
      paidAt: payload.paidAt ? new Date(payload.paidAt) : new Date(),
      receivedBy: userId ?? null,
    });
    order.paidAmount = (order.paidAmount ?? 0) + payload.amount;
    await order.save();
    return order.toObject();
  }

  async removePayment(shopId: string, orderId: string, paymentId: string) {
    const order = await this.findDocument(shopId, orderId);
    const index = order.payments.findIndex((p) => String((p as { _id?: unknown })._id) === paymentId);
    if (index < 0) {
      throw new NotFoundException("Payment not found");
    }

    order.payments.splice(index, 1);
    order.paidAmount = order.payments.reduce((sum, p) => sum + p.amount, 0);
    await order.save();
    return order.toObject();
  }

  async remove(shopId: string, orderId: string) {
    if (!isValidObjectId(orderId)) {
      throw new NotFoundException("Order not found");
    }
    const deleted = await this.orderModel.findOneAndDelete({ _id: orderId, shopId }).lean();
    if (!deleted) {
      throw new NotFoundException("Order not found");
    }
    return { success: true };
  }
}
