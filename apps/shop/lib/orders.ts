import { MATERIAL_CATEGORIES, MATERIAL_UNITS } from "./inventory";

export type Measurements = Record<string, string | number | boolean>;

export interface Customer {
  _id: string;
  name: string;
  phone: string;
  address?: string;
  /** Legacy flat measurements; used as a fallback for pre-filling. */
  measurements?: Measurements;
  measurementsByType?: Record<string, Measurements>;
  /** Set when the customer has connected the customer app. */
  accountId?: string | null;
  /** When the open customer-app invite code stops working. */
  appInviteExpiresAt?: string | null;
  createdAt?: string;
}

export interface Catalog {
  clothTypes: string[];
  measurementLabels: string[];
  /** Measurement names owned by each cloth type; a type without an entry uses measurementLabels. */
  clothTypeMeasurements: Record<string, string[]>;
  /** Labels answered yes/no (e.g. Hata, Button, Koti); their values are booleans. */
  booleanMeasurements: string[];
  /** The shop's stock types and units (built-in keys or its own words), edited in Settings. */
  stockCategories: string[];
  stockUnits: string[];
  /** Fabric names suggested on order items; empty suggests none. */
  fabricNames: string[];
}

/** The default fabric suggestions, until a shop edits its list. */
export const FABRIC_SUGGESTIONS = [
  "Cotton",
  "Linen",
  "Silk",
  "Khadi",
  "Jamdani",
  "Muslin",
  "Georgette",
  "Chiffon",
  "Denim",
  "Polyester",
  "Wool",
  "Twill",
];

export const EMPTY_CATALOG: Catalog = {
  clothTypes: [],
  measurementLabels: [],
  clothTypeMeasurements: {},
  booleanMeasurements: [],
  stockCategories: [...MATERIAL_CATEGORIES],
  stockUnits: [...MATERIAL_UNITS],
  fabricNames: [...FABRIC_SUGGESTIONS],
};

export function normalizeCatalog(raw: Partial<Catalog> | null | undefined): Catalog {
  return {
    clothTypes: raw?.clothTypes ?? [],
    measurementLabels: raw?.measurementLabels ?? [],
    clothTypeMeasurements: raw?.clothTypeMeasurements ?? {},
    booleanMeasurements: raw?.booleanMeasurements ?? [],
    // A list the shop never edited is missing: it starts as the built-in one.
    stockCategories: raw?.stockCategories?.length ? raw.stockCategories : [...MATERIAL_CATEGORIES],
    stockUnits: raw?.stockUnits?.length ? raw.stockUnits : [...MATERIAL_UNITS],
    fabricNames: raw?.fabricNames ?? [...FABRIC_SUGGESTIONS],
  };
}

export function isBooleanLabel(catalog: Catalog, label: string) {
  return catalog.booleanMeasurements.includes(label);
}

/**
 * The measurement names for a cloth type. Each type owns its list (in its own
 * order); a type without a list yet falls back to the shop-wide labels.
 */
export function labelsForType(catalog: Catalog, clothType: string): string[] {
  const own = catalog.clothTypeMeasurements[clothType];
  return own ?? catalog.measurementLabels;
}

/**
 * A customer's saved measurements for a cloth type: values saved for that type,
 * falling back to legacy flat values for the type's own labels.
 */
export function savedForType(catalog: Catalog, customer: Customer | null | undefined, clothType: string): Measurements {
  if (!customer) return {};
  const labels = labelsForType(catalog, clothType);
  const legacy = Object.fromEntries(
    Object.entries(customer.measurements ?? {}).filter(([label]) => labels.includes(label)),
  );
  return { ...legacy, ...(customer.measurementsByType?.[clothType] ?? {}) };
}

/** A past item's measurements for a reorder: the customer's profile wins, the old item only fills what it lacks. */
export function reorderMeasurements(catalog: Catalog, customer: Customer | null | undefined, item: OrderItem): Measurements {
  return { ...item.measurements, ...savedForType(catalog, customer, item.clothType) };
}

/**
 * The customer's measurementsByType after saving order items to their profile, or
 * null when nothing changes. Only values that differ from `before` (default: the
 * profile itself) win, so editing one value on an old order doesn't bring back its
 * other old ones. Saved per cloth type: a shirt's Length never overwrites a pant's.
 */
export function profileWithItems(
  catalog: Catalog,
  customer: Customer,
  items: Array<{ item: OrderItem; before?: Measurements }>,
): Record<string, Measurements> | null {
  let next = customer;
  for (const { item, before = savedForType(catalog, customer, item.clothType) } of items) {
    const edited = Object.entries(item.measurements ?? {}).filter(([label, value]) => String(before[label]) !== String(value));
    if (edited.length === 0) continue;
    const merged = { ...reorderMeasurements(catalog, next, item), ...Object.fromEntries(edited) };
    next = { ...next, measurementsByType: { ...next.measurementsByType, [item.clothType]: merged } };
  }
  return next === customer ? null : next.measurementsByType ?? null;
}

export interface OrderItem {
  clothType: string;
  /** Per piece: making charge + fabric price when split. */
  price: number;
  /** Making charge (mojuri) per piece. */
  makingCharge?: number;
  /** Fabric price per piece, when the shop supplies the fabric. */
  fabricPrice?: number;
  /** Fabric length per piece (yards) and rate, when the fabric price came from them. */
  fabricQty?: number;
  fabricRate?: number;
  quantity: number;
  measurements?: Measurements;
  /** নেওয়া মাপ (taken from the body) or তৈরি মাপ (copied from a garment the customer brought). */
  measurementType?: "taken" | "ready";
  /** Whose cloth it is: the customer's own or the shop's. */
  fabricSource?: "customer" | "shop";
  fabric?: string;
  color?: string;
  colorHex?: string;
  styleNotes?: string;
}

/** True when an item has any fabric or style detail worth showing. */
export function hasFabricDetails(item: OrderItem) {
  return !!(item.fabricSource || item.fabric || item.color || item.colorHex || item.styleNotes);
}

export interface OrderPayment {
  _id: string;
  amount: number;
  method: string;
  note?: string;
  paidAt: string;
  receivedBy?: string | null;
}

export interface Order {
  _id: string;
  orderNo?: number;
  customerId: string;
  clothType?: string;
  orderItems?: OrderItem[];
  measurements?: Measurements;
  status: string;
  /** Absent when the user lacks permission to see payments. */
  amount: number;
  discount?: number;
  paidAmount?: number;
  payments?: OrderPayment[];
  statusHistory?: Array<{ status: string; at: string; by?: string | null }>;
  deliveryDate?: string | null;
  assignedTo?: string | null;
  notes?: string;
  /** Urgent orders are flagged in red everywhere, including the memo. */
  priority?: "normal" | "urgent";
  /** "customer" when the customer placed it from the customer app. */
  source?: "shop" | "customer";
  customerNote?: string;
  createdAt?: string;
}

export interface StaffMember {
  _id: string;
  name?: string;
  email: string;
  phone?: string;
  role: string;
  active?: boolean;
}

export const ORDER_STATUSES = [
  "draft",
  "confirmed",
  "in_tailoring",
  "ready",
  "delivered",
  "cancelled",
] as const;

/** Orders still being worked on (not finished, not cancelled). */
export const OPEN_STATUSES = ["draft", "confirmed", "in_tailoring", "ready"];

export const PAYMENT_METHODS = ["cash", "bkash", "nagad", "card", "other"] as const;

export const STATUS_STYLE: Record<string, { dot: string; badge: string }> = {
  draft: { dot: "bg-ink/30", badge: "bg-ink/[0.07] text-ink/70" },
  confirmed: { dot: "bg-blue-500", badge: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200" },
  in_tailoring: { dot: "bg-amber-500", badge: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200" },
  ready: { dot: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200" },
  delivered: { dot: "bg-teal", badge: "bg-teal/10 text-teal ring-1 ring-inset ring-teal/20" },
  cancelled: { dot: "bg-coral", badge: "bg-coral/10 text-coral ring-1 ring-inset ring-coral/20" },
};

export const isUrgent = (order: Pick<Order, "priority">) => order.priority === "urgent";

export function formatOrderNo(order: Pick<Order, "_id" | "orderNo">) {
  return order.orderNo ? `#${String(order.orderNo).padStart(4, "0")}` : `#${order._id.slice(-6).toUpperCase()}`;
}

/**
 * An item's price split into making charge and fabric, per piece. Items saved
 * before the split count their whole price as the making charge.
 */
export function priceParts(item: Pick<OrderItem, "price" | "makingCharge" | "fabricPrice" | "fabricQty" | "fabricRate">) {
  const split = item.makingCharge !== undefined || item.fabricPrice !== undefined;
  return {
    making: split ? item.makingCharge ?? 0 : item.price ?? 0,
    fabric: split ? item.fabricPrice ?? 0 : 0,
    fabricQty: item.fabricQty,
    fabricRate: item.fabricRate,
  };
}

/** Making charge and fabric totals across an order's items. */
export function orderPriceTotals(items: OrderItem[]) {
  return items.reduce(
    (sum, item) => {
      const parts = priceParts(item);
      return { making: sum.making + parts.making * item.quantity, fabric: sum.fabric + parts.fabric * item.quantity };
    },
    { making: 0, fabric: 0 },
  );
}

export function orderItems(order: Order): OrderItem[] {
  if (order.orderItems?.length) return order.orderItems;
  return [{ clothType: order.clothType ?? "—", price: order.amount ?? 0, quantity: 1, measurements: order.measurements ?? {} }];
}

export interface PastItem {
  order: Order;
  item: OrderItem;
  /** `<orderId>:<index>` of every past item this stands for, its own first. */
  keys: string[];
}

export function pastItemsOf(order: Order): PastItem[] {
  return orderItems(order).map((item, idx) => ({ order, item, keys: [`${order._id}:${idx}`] }));
}

/**
 * Every different item across past orders (newest first). Items are the same when
 * garment, fabric, color and style match; measurements don't count because a reorder
 * takes them from the profile. The newest copy is kept, so its price is the latest one.
 */
export function distinctPastItems(orders: Order[]): PastItem[] {
  const byLook = new Map<string, PastItem>();
  const text = (value?: string) => (value ?? "").trim().toLowerCase();
  for (const past of orders.flatMap(pastItemsOf)) {
    const { item } = past;
    const look = JSON.stringify([
      text(item.clothType),
      item.fabricSource ?? "",
      text(item.fabric),
      text(item.color),
      text(item.colorHex),
      text(item.styleNotes),
    ]);
    const seen = byLook.get(look);
    if (seen) seen.keys.push(...past.keys);
    else byLook.set(look, past);
  }
  return [...byLook.values()];
}

export function payable(order: Order) {
  return Math.max((order.amount ?? 0) - (order.discount ?? 0), 0);
}

export function dueAmount(order: Order) {
  if (order.status === "cancelled") return 0;
  return Math.max(payable(order) - (order.paidAmount ?? 0), 0);
}

function startOfDay(date: Date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Days from today until delivery; negative when overdue, null without a date. */
export function daysUntilDelivery(order: Order) {
  if (!order.deliveryDate) return null;
  const diff = startOfDay(new Date(order.deliveryDate)).getTime() - startOfDay(new Date()).getTime();
  return Math.round(diff / 86_400_000);
}

export function isOverdue(order: Order) {
  const days = daysUntilDelivery(order);
  return days !== null && days < 0 && OPEN_STATUSES.includes(order.status);
}

/**
 * Converts the editor's label/value rows into a measurements object. Yes/no rows
 * hold "true" / "false" in the editor and are saved as booleans.
 */
export function rowsToMeasurements(rows: Array<{ label: string; value: string }>): Measurements {
  return rows.reduce<Measurements>((acc, row) => {
    const label = row.label.trim();
    const raw = row.value.trim();
    if (!label || !raw) return acc;
    if (raw === "true" || raw === "false") {
      acc[label] = raw === "true";
      return acc;
    }
    const num = Number(raw);
    acc[label] = Number.isNaN(num) ? raw : num;
    return acc;
  }, {});
}

/**
 * Builds editor rows: one per catalog label (pre-filled from `values`), then any
 * extra labels already present in `values`.
 */
export function measurementRows(labels: string[], values: Measurements = {}) {
  const rows = labels.map((label) => ({ label, value: values[label] !== undefined ? String(values[label]) : "" }));
  for (const [label, value] of Object.entries(values)) {
    if (!labels.includes(label)) rows.push({ label, value: String(value) });
  }
  return rows;
}
