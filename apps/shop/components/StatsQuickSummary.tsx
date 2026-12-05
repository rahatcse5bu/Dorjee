"use client";

import Link from "next/link";
import { useMemo } from "react";
import { CalendarClock, ClipboardList } from "lucide-react";
import { TranslationKey, useI18n } from "../lib/i18n";
import { Customer, daysUntilDelivery, dueAmount, formatOrderNo, Order, orderItems, payable, STATUS_STYLE } from "../lib/orders";
import { cardClass } from "./ui";

const DAY = 86_400_000;
const PERIODS = ["today", "yesterday", "last7", "thisMonth", "lastMonth"] as const;
type Period = (typeof PERIODS)[number];

interface Totals {
  count: number;
  value: number;
  paid: number;
  due: number;
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** The [start, end) window of each fixed period. */
function periodWindow(period: Period): [Date, Date] {
  const today = startOfDay(new Date());
  const tomorrow = new Date(today.getTime() + DAY);
  switch (period) {
    case "today":
      return [today, tomorrow];
    case "yesterday":
      return [new Date(today.getTime() - DAY), today];
    case "last7":
      return [new Date(today.getTime() - 6 * DAY), tomorrow];
    case "thisMonth":
      return [new Date(today.getFullYear(), today.getMonth(), 1), tomorrow];
    case "lastMonth":
      return [new Date(today.getFullYear(), today.getMonth() - 1, 1), new Date(today.getFullYear(), today.getMonth(), 1)];
  }
}

const paidOn = (o: Order) => Math.min(o.paidAmount ?? 0, payable(o));

function sum(list: Order[]): Totals {
  return list.reduce((t, o) => ({ count: t.count + 1, value: t.value + payable(o), paid: t.paid + paidOn(o), due: t.due + dueAmount(o) }), {
    count: 0,
    value: 0,
    paid: 0,
    due: 0,
  });
}

/** When the order was marked delivered, if it was. */
function deliveredAt(o: Order) {
  const entry = [...(o.statusHistory ?? [])].reverse().find((h) => h.status === "delivered");
  return entry ? new Date(entry.at) : null;
}

/**
 * Fixed-period summary for the Statistics page: orders taken today, yesterday,
 * in the last 7 days, this month and last month (count, value, paid, due), then
 * today's deliveries one by one. It ignores the page filters on purpose.
 */
export function StatsQuickSummary({ orders, customers, canSeeMoney }: { orders: Order[]; customers: Record<string, Customer>; canSeeMoney: boolean }) {
  const { t, money, num, date } = useI18n();

  const { rows, deliveries, deliveryTotals } = useMemo(() => {
    const live = orders.filter((o) => o.status !== "cancelled");
    const rows = PERIODS.map((period) => {
      const [start, end] = periodWindow(period);
      const list = live.filter((o) => {
        if (!o.createdAt) return false;
        const d = new Date(o.createdAt);
        return d >= start && d < end;
      });
      return { period, start, end, ...sum(list) };
    });

    // Due today, or actually handed over today (even if it was due another day).
    const [todayStart, todayEnd] = periodWindow("today");
    const deliveries = live
      .filter((o) => {
        if (daysUntilDelivery(o) === 0) return true;
        const at = deliveredAt(o);
        return !!at && at >= todayStart && at < todayEnd;
      })
      .sort((a, b) => Number(a.status === "delivered") - Number(b.status === "delivered") || (a.orderNo ?? 0) - (b.orderNo ?? 0));
    return { rows, deliveries, deliveryTotals: sum(deliveries) };
  }, [orders]);

  const delivered = deliveries.filter((o) => o.status === "delivered").length;
  const range = (start: Date, end: Date) => {
    const last = new Date(end.getTime() - DAY);
    return start.getTime() === last.getTime() ? date(start) : `${date(start)} – ${date(last)}`;
  };
  const th = "px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-ink/50";
  const thNum = `${th} text-right`;
  const td = "px-4 py-3";
  const tdNum = `${td} text-right tabular-nums`;

  return (
    <div className="space-y-5">
      {/* Orders by period */}
      <div className={`${cardClass} overflow-hidden`}>
        <h2 className="flex items-center gap-2 border-b border-ink/10 px-5 py-3.5 font-semibold text-ink">
          <ClipboardList className="h-4 w-4 text-teal" />
          {t("quick.ordersTitle")}
        </h2>
        <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
          {rows.map((r) => (
            <div key={r.period} className={`rounded-xl border p-3.5 ${r.period === "today" ? "border-teal/40 bg-teal/[0.05]" : "border-ink/10"}`}>
              <p className={`text-sm font-semibold ${r.period === "today" ? "text-teal" : "text-ink"}`}>{t(`quick.p.${r.period}` as TranslationKey)}</p>
              <p className="text-[11px] text-ink/45">{range(r.start, r.end)}</p>
              <p className="mt-2 text-2xl font-bold leading-none text-ink">{num(r.count)}</p>
              <p className="mt-0.5 text-[11px] text-ink/50">{t("quick.orders")}</p>
              {canSeeMoney && (
                <dl className="mt-2.5 space-y-0.5 border-t border-ink/[0.07] pt-2 text-xs">
                  <div className="flex justify-between gap-1">
                    <dt className="text-ink/50">{t("quick.value")}</dt>
                    <dd className="font-semibold tabular-nums text-ink">{money(r.value)}</dd>
                  </div>
                  <div className="flex justify-between gap-1">
                    <dt className="text-ink/50">{t("quick.paid")}</dt>
                    <dd className="font-semibold tabular-nums text-emerald-700">{money(r.paid)}</dd>
                  </div>
                  <div className="flex justify-between gap-1">
                    <dt className="text-ink/50">{t("quick.due")}</dt>
                    <dd className={`font-semibold tabular-nums ${r.due > 0 ? "text-coral" : "text-ink/40"}`}>{money(r.due)}</dd>
                  </div>
                </dl>
              )}
            </div>
          ))}
        </div>
        <p className="border-t border-ink/[0.06] px-5 py-2.5 text-[11px] text-ink/45">{t("quick.ordersNote")}</p>
      </div>

      {/* Today's deliveries */}
      <div className={`${cardClass} overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 px-5 py-3.5">
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <CalendarClock className="h-4 w-4 text-teal" />
            {t("quick.deliveriesTitle")}
          </h2>
          {deliveries.length > 0 && (
            <span className="rounded-full bg-teal/10 px-2.5 py-0.5 text-xs font-semibold text-teal">
              {t("daily.deliveredOf", { n: num(delivered), total: num(deliveries.length) })}
            </span>
          )}
        </div>
        {deliveries.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-ink/50">{t("quick.noDeliveries")}</p>
        ) : (
          <>
          {/* Phone: one card per order */}
          <ul className="divide-y divide-ink/[0.06] md:hidden">
            {deliveries.map((o) => {
              const customer = customers[o.customerId];
              const due = dueAmount(o);
              return (
                <li key={o._id}>
                  <Link href={`/orders/${o._id}`} className="block px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex min-w-0 items-center gap-2 text-sm">
                        <span className="font-mono font-semibold text-ink">{formatOrderNo(o)}</span>
                        <span className="truncate font-medium text-ink/80">{customer?.name ?? t("common.deletedCustomer")}</span>
                      </p>
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-ink/65">
                        <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[o.status]?.dot ?? "bg-ink/30"}`} />
                        {t(`status.${o.status}` as TranslationKey)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-ink/45">
                      {[customer?.phone, orderItems(o).map((i) => i.clothType).join(", ")].filter(Boolean).join(" · ")}
                    </p>
                    {canSeeMoney && (
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <p>
                          <span className="block text-ink/45">{t("quick.value")}</span>
                          <span className="font-semibold text-ink">{money(payable(o))}</span>
                        </p>
                        <p>
                          <span className="block text-ink/45">{t("quick.paid")}</span>
                          <span className="font-semibold text-emerald-700">{money(paidOn(o))}</span>
                        </p>
                        <p>
                          <span className="block text-ink/45">{t("quick.due")}</span>
                          <span className={`font-semibold ${due > 0 ? "text-coral" : "text-emerald-700"}`}>{due > 0 ? money(due) : t("orders.fullyPaid")}</span>
                        </p>
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
            {canSeeMoney && (
              <li className="grid grid-cols-3 gap-2 bg-paper/60 px-4 py-3 text-xs font-semibold">
                <p>
                  <span className="block font-normal text-ink/45">{t("quick.total")} · {t("quick.value")}</span>
                  {money(deliveryTotals.value)}
                </p>
                <p className="text-emerald-700">
                  <span className="block font-normal text-ink/45">{t("quick.paid")}</span>
                  {money(deliveryTotals.paid)}
                </p>
                <p className="text-coral">
                  <span className="block font-normal text-ink/45">{t("quick.due")}</span>
                  {money(deliveryTotals.due)}
                </p>
              </li>
            )}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-paper/60">
                <tr>
                  <th className={th}>{t("quick.orderNo")}</th>
                  <th className={th}>{t("quick.customer")}</th>
                  <th className={th}>{t("quick.status")}</th>
                  {canSeeMoney && (
                    <>
                      <th className={thNum}>{t("quick.value")}</th>
                      <th className={thNum}>{t("quick.paid")}</th>
                      <th className={thNum}>{t("quick.due")}</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/[0.06]">
                {deliveries.map((o) => {
                  const customer = customers[o.customerId];
                  const due = dueAmount(o);
                  return (
                    <tr key={o._id} className="hover:bg-teal/[0.03]">
                      <td className={td}>
                        <Link href={`/orders/${o._id}`} className="font-mono font-semibold text-ink hover:text-teal">
                          {formatOrderNo(o)}
                        </Link>
                        {o.priority === "urgent" && <span className="ml-1.5 rounded-full bg-coral px-1.5 py-px text-[10px] font-bold text-white">{t("priority.urgent")}</span>}
                      </td>
                      <td className={td}>
                        <p className="font-medium text-ink">{customer?.name ?? t("common.deletedCustomer")}</p>
                        <p className="max-w-[220px] truncate text-[11px] text-ink/45">
                          {[customer?.phone, orderItems(o).map((i) => i.clothType).join(", ")].filter(Boolean).join(" · ")}
                        </p>
                      </td>
                      <td className={td}>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-ink/70">
                          <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[o.status]?.dot ?? "bg-ink/30"}`} />
                          {t(`status.${o.status}` as TranslationKey)}
                        </span>
                      </td>
                      {canSeeMoney && (
                        <>
                          <td className={`${tdNum} text-ink`}>{money(payable(o))}</td>
                          <td className={`${tdNum} text-emerald-700`}>{money(paidOn(o))}</td>
                          <td className={`${tdNum} font-semibold ${due > 0 ? "text-coral" : "text-emerald-700"}`}>
                            {due > 0 ? money(due) : t("orders.fullyPaid")}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {canSeeMoney && (
                <tfoot className="border-t-2 border-ink/10 bg-paper/60 font-semibold">
                  <tr>
                    <td className={td} colSpan={3}>
                      {t("quick.total")} · {num(deliveryTotals.count)}
                    </td>
                    <td className={`${tdNum} text-ink`}>{money(deliveryTotals.value)}</td>
                    <td className={`${tdNum} text-emerald-700`}>{money(deliveryTotals.paid)}</td>
                    <td className={`${tdNum} text-coral`}>{money(deliveryTotals.due)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          </>
        )}
      </div>
    </div>
  );
}
