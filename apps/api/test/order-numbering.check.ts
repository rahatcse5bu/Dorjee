/**
 * Self-check of order numbers: automatic, a set starting number, and numbers the shop types. No database.
 * Run from apps/api: npx ts-node --project tsconfig.json test/order-numbering.check.ts
 */
import "reflect-metadata";
import assert from "node:assert/strict";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { CreateOrderDto } from "../src/modules/orders/dto/create-order.dto";
import { OrdersService } from "../src/modules/orders/orders.service";

const orders: Array<{ orderNo: number }> = [];
let seq = 0;
let mode = "auto";
const chain = (value: unknown): object => ({ sort: () => chain(value), select: () => chain(value), lean: async () => value });
const highest = () => (orders.length ? { orderNo: Math.max(...orders.map((o) => o.orderNo)) } : null);

const service = new OrdersService(
  {
    find: () => chain([]),
    findOne: () => chain(highest()),
    exists: async (q: { orderNo: number }) => (orders.some((o) => o.orderNo === q.orderNo) ? { _id: 1 } : null),
    create: async (doc: { orderNo: number }) => (orders.push(doc), { ...doc, assignedTo: null }),
  } as never,
  {
    findOneAndUpdate: (_q: unknown, u: { $inc: { seq: number } }) => ({ lean: async () => ({ seq: (seq += u.$inc.seq) }) }),
    updateOne: async (_q: unknown, u: { $max?: { seq: number }; $set?: { seq: number } }) => {
      if (u.$max) seq = Math.max(seq, u.$max.seq);
      if (u.$set) seq = u.$set.seq;
    },
    findOne: () => ({ lean: async () => ({ seq }) }),
  } as never,
  {} as never,
  { orderAssignmentChanged: async () => undefined } as never,
  {
    findById: () => chain({ orderNumbering: mode }),
    exists: async (q: { orderNumbering: string }) => (q.orderNumbering === mode ? { _id: 1 } : null),
    updateOne: async (_q: unknown, u: { $set: { orderNumbering: string } }) => void (mode = u.$set.orderNumbering),
  } as never,
  {} as never,
);

const order = async (orderNo?: number) =>
  (await service.create("s1", { customerId: "c1", clothType: "Panjabi", amount: 100, orderItems: [{ clothType: "Panjabi", price: 100, quantity: 1 }], orderNo } as CreateOrderDto)).orderNo;

void (async () => {
  // Automatic from 1.
  assert.equal(await order(), 1);
  assert.equal(await order(), 2);
  assert.deepEqual(await service.numbering("s1"), { mode: "auto", next: 3, lowest: 3 });

  // The start can move up, never onto a number in use.
  await assert.rejects(service.setNumbering("s1", { next: 2 }), BadRequestException);
  assert.equal((await service.setNumbering("s1", { next: 1001 })).next, 1001);
  assert.equal(await order(), 1001);
  // A typed number is ignored while numbering is automatic.
  assert.equal(await order(50), 1002);

  // Typed numbers: any free one, and the automatic count moves past it.
  assert.equal((await service.setNumbering("s1", { mode: "custom" })).mode, "custom");
  assert.equal(await order(500), 500);
  await assert.rejects(order(500), ConflictException);
  assert.equal(await order(5000), 5000);
  assert.equal(await order(), 5001);
  assert.deepEqual(await service.numbering("s1"), { mode: "custom", next: 5002, lowest: 5002 });
  await assert.rejects(service.setNumbering("s1", { next: 4000 }), BadRequestException);
  console.log("order-numbering.check: all passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
