"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ChevronLeft, ChevronRight, ClipboardList, Eye, Loader2, Package, Search, Users, X } from "lucide-react";
import { apiRequest } from "../lib/api";
import { getAdminToken } from "../lib/auth";

type Tab = "orders" | "customers" | "stock";
type Measurements = Record<string, string | number | boolean>;

interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pages: number;
}

interface OrderRow {
  _id: string;
  orderNo?: number;
  customerName: string | null;
  customerPhone: string | null;
  status: string;
  priority?: string;
  source?: string;
  orderItems?: Array<{ clothType: string; quantity: number }>;
  clothType?: string;
  payable: number;
  paidAmount?: number;
  due: number;
  deliveryDate?: string | null;
  createdAt: string;
}

interface OrderDetail extends OrderRow {
  customer: { name: string; phone: string; address?: string } | null;
  discount?: number;
  amount: number;
  notes?: string;
  customerNote?: string;
  assignedTo?: string | null;
  staff: Record<string, string>;
  orderItems?: Array<{
    clothType: string;
    quantity: number;
    price: number;
    makingCharge?: number;
    fabricPrice?: number;
    fabric?: string;
    color?: string;
    fabricSource?: string;
    styleNotes?: string;
    measurements?: Measurements;
  }>;
  payments?: Array<{ _id: string; amount: number; method: string; note?: string; paidAt: string; receivedBy?: string | null }>;
  statusHistory?: Array<{ status: string; at: string; by?: string | null }>;
}

interface CustomerRow {
  _id: string;
  name: string;
  phone: string;
  address?: string;
  hasApp: boolean;
  orders: number;
  billed: number;
  due: number;
  createdAt: string;
}

interface CustomerDetail extends Omit<CustomerRow, "orders"> {
  measurements?: Measurements;
  measurementsByType?: Record<string, Measurements>;
  orders: OrderRow[];
}

interface Material {
  _id: string;
  name: string;
  category: string;
  color?: string;
  colorHex?: string;
  unit: string;
  quantity: number;
  lowStockAt?: number | null;
  costPerUnit?: number | null;
  supplier?: string;
}

const STATUS: Record<string, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-slate-100 text-slate-600" },
  confirmed: { label: "Confirmed", className: "bg-sky-100 text-sky-700" },
  in_tailoring: { label: "In tailoring", className: "bg-amber-100 text-amber-700" },
  ready: { label: "Ready", className: "bg-emerald-100 text-emerald-700" },
  delivered: { label: "Delivered", className: "bg-teal-100 text-teal-700" },
  cancelled: { label: "Cancelled", className: "bg-red-100 text-red-600" },
};

const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-BD", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const fmtDateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString("en-BD", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const taka = (n: number) => `৳${Math.round(n).toLocaleString()}`;
const orderNo = (o: { orderNo?: number; _id: string }) => (o.orderNo ? `#${String(o.orderNo).padStart(4, "0")}` : `#${o._id.slice(-6)}`);
const garments = (o: Pick<OrderRow, "orderItems" | "clothType">) =>
  o.orderItems?.length ? o.orderItems.map((i) => (i.quantity > 1 ? `${i.clothType} ×${i.quantity}` : i.clothType)).join(", ") : o.clothType ?? "—";
const measureText = (v: string | number | boolean) => (typeof v === "boolean" ? (v ? "Yes" : "No") : String(v));

function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, className: "bg-slate-100 text-slate-600" };
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${s.className}`}>{s.label}</span>;
}

function useAdminGet<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    apiRequest<T>(path, {}, getAdminToken() ?? undefined)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Failed to load"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [path]);
  return { data, error, loading };
}

const th = "px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500";
const thNum = `${th} text-right`;
const td = "px-4 py-3";
const tdNum = `${td} text-right tabular-nums`;

/**
 * Read-only browser of a shop's orders, customers and stock, for admins helping
 * that shop. Opening an order or customer shows everything the shop sees.
 */
export default function ShopDataTabs({ shopId, counts }: { shopId: string; counts: { orders: number; customers: number } }) {
  const [tab, setTab] = useState<Tab>("orders");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [openCustomer, setOpenCustomer] = useState<string | null>(null);

  // Search after the admin stops typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const switchTab = useCallback((next: Tab) => {
    setTab(next);
    setSearch("");
    setQuery("");
    setStatus("");
    setPage(1);
  }, []);

  const params = new URLSearchParams({ page: String(page), ...(query ? { search: query } : {}), ...(status ? { status } : {}) }).toString();
  const orders = useAdminGet<Page<OrderRow>>(tab === "orders" ? `/admin/shops/${shopId}/orders?${params}` : null);
  const customers = useAdminGet<Page<CustomerRow>>(tab === "customers" ? `/admin/shops/${shopId}/customers?${params}` : null);
  const stock = useAdminGet<Material[]>(tab === "stock" ? `/admin/shops/${shopId}/stock` : null);
  const current = tab === "orders" ? orders : tab === "customers" ? customers : stock;
  const paged = tab === "orders" ? orders.data : tab === "customers" ? customers.data : null;

  const tabs: Array<{ key: Tab; label: string; icon: typeof Users; count?: number }> = [
    { key: "orders", label: "Orders", icon: ClipboardList, count: counts.orders },
    { key: "customers", label: "Customers", icon: Users, count: counts.customers },
    { key: "stock", label: "Stock", icon: Package },
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <div className="flex gap-1" role="tablist">
          {tabs.map(({ key, label, icon: Icon, count }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => switchTab(key)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                tab === key ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
              {count !== undefined && <span className={`text-xs ${tab === key ? "text-white/70" : "text-slate-400"}`}>{count.toLocaleString()}</span>}
            </button>
          ))}
        </div>
        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
          <Eye className="h-3.5 w-3.5" /> Read only
        </span>
      </div>

      {tab !== "stock" && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === "orders" ? "Order number, customer name or phone" : "Customer name or phone"}
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </div>
          {tab === "orders" && (
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              aria-label="Status"
            >
              <option value="">All statuses</option>
              <option value="active">Active (not delivered)</option>
              {Object.entries(STATUS).map(([key, s]) => (
                <option key={key} value={key}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
          {paged && <span className="ml-auto text-xs text-slate-500">{paged.total.toLocaleString()} found</span>}
        </div>
      )}

      {current.error ? (
        <div className="m-5 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          {current.error}
        </div>
      ) : !current.data && current.loading ? (
        <div className="flex items-center gap-2 px-5 py-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : (
        <div className={`overflow-x-auto transition-opacity ${current.loading ? "opacity-50" : ""}`}>
          {tab === "orders" && orders.data && (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className={th}>Order</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Garments</th>
                  <th className={th}>Status</th>
                  <th className={th}>Delivery</th>
                  <th className={thNum}>Value</th>
                  <th className={thNum}>Paid</th>
                  <th className={thNum}>Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.data.items.map((o) => (
                  <tr key={o._id} onClick={() => setOpenOrder(o._id)} className="cursor-pointer hover:bg-sky-50/50">
                    <td className={td}>
                      <p className="font-mono font-semibold text-slate-800">{orderNo(o)}</p>
                      <p className="text-xs text-slate-400">{fmtDate(o.createdAt)}</p>
                    </td>
                    <td className={td}>
                      <p className="font-medium text-slate-800">{o.customerName ?? <span className="italic text-slate-400">Deleted</span>}</p>
                      <p className="font-mono text-xs text-slate-400">{o.customerPhone}</p>
                    </td>
                    <td className={`${td} max-w-[200px] truncate text-slate-600`}>{garments(o)}</td>
                    <td className={td}>
                      <StatusBadge status={o.status} />
                      {o.priority === "urgent" && <span className="ml-1 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">URGENT</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap text-slate-600`}>{fmtDate(o.deliveryDate)}</td>
                    <td className={`${tdNum} text-slate-800`}>{taka(o.payable)}</td>
                    <td className={`${tdNum} text-emerald-700`}>{taka(o.paidAmount ?? 0)}</td>
                    <td className={`${tdNum} font-semibold ${o.due > 0 ? "text-red-600" : "text-slate-400"}`}>{taka(o.due)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "orders" && orders.data?.items.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No orders found.</p>}

          {tab === "customers" && customers.data && (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className={th}>Name</th>
                  <th className={th}>Phone</th>
                  <th className={th}>Address</th>
                  <th className={thNum}>Orders</th>
                  <th className={thNum}>Billed</th>
                  <th className={thNum}>Due</th>
                  <th className={th}>Added</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.data.items.map((c) => (
                  <tr key={c._id} onClick={() => setOpenCustomer(c._id)} className="cursor-pointer hover:bg-sky-50/50">
                    <td className={`${td} font-medium text-slate-800`}>
                      {c.name}
                      {c.hasApp && <span className="ml-1.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">App</span>}
                    </td>
                    <td className={`${td} font-mono text-xs text-slate-600`}>{c.phone}</td>
                    <td className={`${td} max-w-[200px] truncate text-slate-500`}>{c.address || "—"}</td>
                    <td className={`${tdNum} text-slate-800`}>{c.orders}</td>
                    <td className={`${tdNum} text-slate-800`}>{taka(c.billed)}</td>
                    <td className={`${tdNum} font-semibold ${c.due > 0 ? "text-red-600" : "text-slate-400"}`}>{taka(c.due)}</td>
                    <td className={`${td} whitespace-nowrap text-slate-500`}>{fmtDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "customers" && customers.data?.items.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No customers found.</p>}

          {tab === "stock" && stock.data && (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className={th}>Material</th>
                  <th className={th}>Category</th>
                  <th className={thNum}>In stock</th>
                  <th className={thNum}>Cost / unit</th>
                  <th className={thNum}>Stock value</th>
                  <th className={th}>Supplier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stock.data.map((m) => {
                  const low = m.lowStockAt != null && m.quantity <= m.lowStockAt;
                  return (
                    <tr key={m._id}>
                      <td className={td}>
                        <span className="inline-flex items-center gap-2 font-medium text-slate-800">
                          {m.colorHex && <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: m.colorHex }} />}
                          {m.name}
                        </span>
                        {m.color && <p className="text-xs text-slate-400">{m.color}</p>}
                      </td>
                      <td className={`${td} capitalize text-slate-600`}>{m.category}</td>
                      <td className={`${tdNum} font-semibold ${low ? "text-red-600" : "text-slate-800"}`}>
                        {m.quantity.toLocaleString()} {m.unit}
                        {low && <span className="ml-1 text-[10px] font-bold">LOW</span>}
                      </td>
                      <td className={`${tdNum} text-slate-600`}>{m.costPerUnit != null ? taka(m.costPerUnit) : "—"}</td>
                      <td className={`${tdNum} text-slate-800`}>{m.costPerUnit != null ? taka(m.costPerUnit * m.quantity) : "—"}</td>
                      <td className={`${td} text-slate-500`}>{m.supplier || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {tab === "stock" && stock.data?.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No stock items.</p>}
        </div>
      )}

      {paged && paged.pages > 1 && (
        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm">
          <span className="text-slate-500">
            Page {paged.page} of {paged.pages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Previous
            </button>
            <button
              type="button"
              disabled={page >= paged.pages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {openOrder && <OrderDrawer shopId={shopId} orderId={openOrder} onClose={() => setOpenOrder(null)} />}
      {openCustomer && (
        <CustomerDrawer
          shopId={shopId}
          customerId={openCustomer}
          onClose={() => setOpenCustomer(null)}
          onOpenOrder={(id) => {
            setOpenCustomer(null);
            setOpenOrder(id);
          }}
        />
      )}
    </section>
  );
}

function Drawer({ title, subtitle, onClose, children }: { title: string; subtitle?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Rendered on <body> so the page layout can't shift or clip it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose}>
      <aside role="dialog" aria-modal className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-800">{title}</h2>
            {subtitle && <div className="mt-0.5 text-sm text-slate-500">{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</h3>
      {children}
    </div>
  );
}

function MeasurementGrid({ values }: { values?: Measurements }) {
  const entries = Object.entries(values ?? {}).filter(([, v]) => v !== "" && v !== null && v !== undefined);
  if (!entries.length) return <p className="text-xs text-slate-400">No measurements.</p>;
  return (
    <dl className="grid grid-cols-3 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
      {entries.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-2 border-b border-dashed border-slate-100 py-0.5">
          <dt className="truncate text-slate-500">{k}</dt>
          <dd className="font-medium text-slate-800">{measureText(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

function OrderDrawer({ shopId, orderId, onClose }: { shopId: string; orderId: string; onClose: () => void }) {
  const { data: o, error } = useAdminGet<OrderDetail>(`/admin/shops/${shopId}/orders/${orderId}`);
  return (
    <Drawer
      title={o ? `Order ${orderNo(o)}` : "Order"}
      subtitle={o && <span className="inline-flex items-center gap-2"><StatusBadge status={o.status} /> Taken {fmtDate(o.createdAt)}</span>}
      onClose={onClose}
    >
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!o && !error && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </p>
      )}
      {o && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Section title="Customer">
              <p className="font-medium text-slate-800">{o.customer?.name ?? "Deleted customer"}</p>
              {o.customer && <p className="font-mono text-xs text-slate-500">{o.customer.phone}</p>}
              {o.customer?.address && <p className="text-xs text-slate-500">{o.customer.address}</p>}
            </Section>
            <Section title="Details">
              <dl className="space-y-0.5 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">Delivery</dt><dd className="text-slate-800">{fmtDate(o.deliveryDate)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Assigned to</dt><dd className="text-slate-800">{(o.assignedTo && o.staff[o.assignedTo]) || "—"}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">Priority</dt><dd className={o.priority === "urgent" ? "font-semibold text-red-600" : "text-slate-800"}>{o.priority === "urgent" ? "Urgent" : "Normal"}</dd></div>
                {o.source === "customer" && <div className="flex justify-between"><dt className="text-slate-500">Placed by</dt><dd className="text-slate-800">Customer app</dd></div>}
              </dl>
            </Section>
          </div>

          <Section title="Garments">
            <div className="space-y-3">
              {(o.orderItems ?? []).map((item, i) => (
                <div key={i} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-800">
                      {item.clothType} <span className="font-normal text-slate-500">× {item.quantity}</span>
                    </p>
                    <p className="text-sm font-medium text-slate-800">{taka(item.price * item.quantity)}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {[
                      item.fabricSource === "customer" ? "Customer's fabric" : item.fabricSource === "shop" ? "Shop's fabric" : null,
                      item.fabric,
                      item.color,
                      item.makingCharge ? `Making ${taka(item.makingCharge)}` : null,
                      item.fabricPrice ? `Fabric ${taka(item.fabricPrice)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {item.styleNotes && <p className="mt-1 text-xs italic text-slate-600">{item.styleNotes}</p>}
                  <div className="mt-2">
                    <MeasurementGrid values={item.measurements} />
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Bill">
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Amount</dt><dd className="text-slate-800">{taka(o.amount)}</dd></div>
              {!!o.discount && <div className="flex justify-between"><dt className="text-slate-500">Discount</dt><dd className="text-slate-800">−{taka(o.discount)}</dd></div>}
              <div className="flex justify-between font-semibold"><dt className="text-slate-700">Total</dt><dd className="text-slate-800">{taka(o.payable)}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Paid</dt><dd className="text-emerald-700">{taka(o.paidAmount ?? 0)}</dd></div>
              <div className="flex justify-between font-semibold"><dt className="text-slate-700">Due</dt><dd className={o.due > 0 ? "text-red-600" : "text-slate-400"}>{taka(o.due)}</dd></div>
            </dl>
          </Section>

          {!!o.payments?.length && (
            <Section title="Payments">
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {o.payments.map((p) => (
                  <li key={p._id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <span>
                      <span className="font-medium text-slate-800">{taka(p.amount)}</span>
                      <span className="text-slate-500"> · {p.method}{p.note ? ` · ${p.note}` : ""}</span>
                    </span>
                    <span className="text-right text-xs text-slate-500">
                      {fmtDateTime(p.paidAt)}
                      {p.receivedBy && o.staff[p.receivedBy] && <span className="block">by {o.staff[p.receivedBy]}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {(o.notes || o.customerNote) && (
            <Section title="Notes">
              {o.notes && <p className="whitespace-pre-wrap text-sm text-slate-700">{o.notes}</p>}
              {o.customerNote && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700"><span className="text-slate-500">From customer:</span> {o.customerNote}</p>}
            </Section>
          )}

          {!!o.statusHistory?.length && (
            <Section title="History">
              <ol className="space-y-1 text-sm">
                {o.statusHistory.map((h, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <StatusBadge status={h.status} />
                    <span className="text-xs text-slate-500">
                      {fmtDateTime(h.at)}
                      {h.by && o.staff[h.by] ? ` · ${o.staff[h.by]}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            </Section>
          )}
        </>
      )}
    </Drawer>
  );
}

function CustomerDrawer({ shopId, customerId, onClose, onOpenOrder }: { shopId: string; customerId: string; onClose: () => void; onOpenOrder: (id: string) => void }) {
  const { data: c, error } = useAdminGet<CustomerDetail>(`/admin/shops/${shopId}/customers/${customerId}`);
  const orders = c?.orders ?? [];
  const due = orders.reduce((s, o) => s + o.due, 0);
  const byType = Object.entries(c?.measurementsByType ?? {}).filter(([, v]) => Object.keys(v ?? {}).length);
  return (
    <Drawer title={c?.name ?? "Customer"} subtitle={c && <span className="font-mono text-xs">{c.phone}</span>} onClose={onClose}>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!c && !error && (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </p>
      )}
      {c && (
        <>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xl font-bold text-slate-800">{orders.length}</p><p className="text-xs text-slate-500">Orders</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xl font-bold text-slate-800">{taka(orders.reduce((s, o) => s + (o.status === "cancelled" ? 0 : o.payable), 0))}</p><p className="text-xs text-slate-500">Billed</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className={`text-xl font-bold ${due > 0 ? "text-red-600" : "text-slate-800"}`}>{taka(due)}</p><p className="text-xs text-slate-500">Due</p></div>
          </div>

          <Section title="Profile">
            <dl className="space-y-0.5 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Address</dt><dd className="text-right text-slate-800">{c.address || "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Customer app</dt><dd className="text-slate-800">{c.hasApp ? "Joined" : "Not joined"}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Added</dt><dd className="text-slate-800">{fmtDate(c.createdAt)}</dd></div>
            </dl>
          </Section>

          <Section title="Saved measurements">
            {byType.length ? (
              <div className="space-y-3">
                {byType.map(([type, values]) => (
                  <div key={type}>
                    <p className="mb-1 text-sm font-semibold text-slate-700">{type}</p>
                    <MeasurementGrid values={values} />
                  </div>
                ))}
              </div>
            ) : (
              <MeasurementGrid values={c.measurements} />
            )}
          </Section>

          <Section title="Orders">
            {orders.length === 0 ? (
              <p className="text-sm text-slate-400">No orders.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                {orders.map((o) => (
                  <li key={o._id}>
                    <button type="button" onClick={() => onOpenOrder(o._id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-sky-50/50">
                      <span className="font-mono font-semibold text-slate-800">{orderNo(o)}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-500">{garments(o)}</span>
                      <StatusBadge status={o.status} />
                      <span className={`w-20 text-right tabular-nums ${o.due > 0 ? "font-semibold text-red-600" : "text-slate-400"}`}>{taka(o.due)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </Drawer>
  );
}
