"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUpRight, CalendarClock, ChevronRight } from "lucide-react";
import { TranslationKey, useI18n } from "../lib/i18n";
import { Customer, daysUntilDelivery, dueAmount, formatOrderNo, OPEN_STATUSES, Order, orderItems, payable, STATUS_STYLE } from "../lib/orders";
import { btnSecondary, cardClass, Skeleton } from "./ui";

const DAY_MS = 86_400_000;
/** Yesterday through six days ahead. */
const FIRST_DAY = -1;
const LAST_DAY = 6;
const OVERDUE = "overdue";
const PAGE_SIZE = 20;

interface DayTotals {
  key: string;
  /** Days from today; null for the overdue bucket. */
  offset: number | null;
  orders: Order[];
  delivered: number;
  bill: number;
  received: number;
  due: number;
  /** Payments actually taken on that calendar day, across all orders. */
  cashIn: number;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Deliveries day by day (overdue, yesterday, today, tomorrow and on), with the
 * bill, what's already paid, what's still due (the money expected at delivery)
 * and the cash taken that day. Picking a day lists its orders.
 */
export function DailyDeliveries({
  orders,
  customers,
  loading,
  canSeeAmounts,
  isTailor,
}: {
  orders: Order[];
  customers: Record<string, Customer>;
  loading: boolean;
  canSeeAmounts: boolean;
  isTailor: boolean;
}) {
  const { t, money, num, date, lang } = useI18n();
  const [selected, setSelected] = useState("0");
  const [shown, setShown] = useState(PAGE_SIZE);
  const strip = useRef<HTMLDivElement>(null);

  // Start the strip at yesterday so today is in view on a phone.
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[data-day="-1"]');
    if (strip.current && el) strip.current.scrollLeft = el.offsetLeft - strip.current.offsetLeft - 20;
  }, [loading]);

  const days = useMemo(() => {
    const blank = (key: string, offset: number | null): DayTotals => ({ key, offset, orders: [], delivered: 0, bill: 0, received: 0, due: 0, cashIn: 0 });
    const overdue = blank(OVERDUE, null);
    const byOffset = new Map<number, DayTotals>();
    for (let i = FIRST_DAY; i <= LAST_DAY; i++) byOffset.set(i, blank(String(i), i));

    const add = (bucket: DayTotals, order: Order) => {
      bucket.orders.push(order);
      if (order.status === "delivered") bucket.delivered += 1;
      bucket.bill += payable(order);
      bucket.received += Math.min(order.paidAmount ?? 0, payable(order));
      bucket.due += dueAmount(order);
    };

    const today = startOfToday().getTime();
    for (const order of orders) {
      if (order.status === "cancelled") continue;
      // Cash taken that day counts every payment, whatever the order's delivery date.
      for (const p of order.payments ?? []) {
        const paidOffset = Math.round((new Date(p.paidAt).setHours(0, 0, 0, 0) - today) / DAY_MS);
        const paidBucket = paidOffset <= 0 ? byOffset.get(paidOffset) : undefined;
        if (paidBucket) paidBucket.cashIn += p.amount;
      }
      const offset = daysUntilDelivery(order);
      if (offset === null) continue;
      const bucket = byOffset.get(offset);
      if (bucket) add(bucket, order);
      // Still open and past its date: overdue, whichever day it was due.
      if (offset < 0 && OPEN_STATUSES.includes(order.status)) add(overdue, order);
    }

    const sortOrders = (list: Order[]) =>
      list.sort((a, b) => Number(a.status === "delivered") - Number(b.status === "delivered") || (daysUntilDelivery(a) ?? 0) - (daysUntilDelivery(b) ?? 0));
    sortOrders(overdue.orders);
    for (const d of byOffset.values()) sortOrders(d.orders);

    return [...(overdue.orders.length ? [overdue] : []), ...byOffset.values()];
  }, [orders]);

  const upcoming = days.filter((d) => d.offset !== null && d.offset >= 0);
  const expectedWeek = upcoming.reduce((s, d) => s + d.due, 0) + (days.find((d) => d.key === OVERDUE)?.due ?? 0);
  const today = days.find((d) => d.offset === 0);
  const current = days.find((d) => d.key === selected) ?? today ?? days[0];

  const locale = lang === "bn" ? "bn-BD" : "en-US";
  const dayName = (d: DayTotals) => {
    if (d.offset === null) return t("dash.group.overdue");
    if (d.offset === -1) return t("daily.yesterday");
    if (d.offset === 0) return t("common.today");
    if (d.offset === 1) return t("common.tomorrow");
    if (d.offset === 2) return t("daily.dayAfter");
    return new Date(startOfToday().getTime() + d.offset * DAY_MS).toLocaleDateString(locale, { weekday: "long" });
  };
  const dayDate = (d: DayTotals) =>
    d.offset === null ? t("daily.earlier") : new Date(startOfToday().getTime() + d.offset * DAY_MS).toLocaleDateString(locale, { day: "numeric", month: "short" });

  return (
    <div className={`${cardClass} overflow-hidden`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ink/10 px-5 py-3.5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <CalendarClock className="h-4 w-4 text-teal" />
            {isTailor ? t("dash.myWork") : t("daily.title")}
          </h2>
          {canSeeAmounts && !loading && (
            <p className="mt-0.5 text-xs text-ink/50">
              {t("daily.expectedWeek")} <span className="font-semibold text-ink">{money(expectedWeek)}</span>
              {today && today.cashIn > 0 && (
                <>
                  {" · "}
                  {t("daily.collectedToday")} <span className="font-semibold text-emerald-700">{money(today.cashIn)}</span>
                </>
              )}
            </p>
          )}
        </div>
        <Link href="/orders" className="inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline">
          {t("dash.viewAll")}
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-28" />
          <Skeleton className="h-10" />
        </div>
      ) : (
        <>
          {/* One card per day; scrolls sideways on a phone. */}
          <div ref={strip} className="flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 py-4" role="tablist" aria-label={t("daily.title")}>
            {days.map((d) => {
              const active = d.key === current.key;
              const isOverdue = d.offset === null;
              const past = d.offset !== null && d.offset < 0;
              return (
                <button
                  key={d.key}
                  data-day={d.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelected(d.key);
                    setShown(PAGE_SIZE);
                  }}
                  className={`w-[150px] shrink-0 snap-start rounded-xl border p-3 text-left transition ${
                    active
                      ? isOverdue
                        ? "border-coral bg-coral/[0.06] ring-2 ring-coral/20"
                        : "border-teal bg-teal/[0.06] ring-2 ring-teal/20"
                      : "border-ink/10 hover:border-ink/25"
                  }`}
                >
                  <p className={`flex items-start gap-1 text-sm font-semibold ${isOverdue ? "text-coral" : d.offset === 0 ? "text-teal" : "text-ink"}`}>
                    {isOverdue && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span className="leading-tight">{dayName(d)}</span>
                  </p>
                  <p className="text-[11px] text-ink/45">{dayDate(d)}</p>
                  <p className="mt-2 text-2xl font-bold leading-none text-ink">{num(d.orders.length)}</p>
                  <p className="mt-0.5 text-[11px] text-ink/50">
                    {past || d.offset === 0
                      ? t("daily.deliveredOf", { n: num(d.delivered), total: num(d.orders.length) })
                      : t("daily.deliveries")}
                  </p>
                  {canSeeAmounts && (
                    <dl className="mt-2.5 space-y-0.5 border-t border-ink/[0.07] pt-2 text-[11px]">
                      <div className="flex justify-between gap-1">
                        <dt className="text-ink/50">{t("daily.bill")}</dt>
                        <dd className="font-semibold text-ink">{money(d.bill)}</dd>
                      </div>
                      <div className="flex justify-between gap-1">
                        <dt className="text-ink/50">{t("daily.received")}</dt>
                        <dd className="font-semibold text-emerald-700">{money(d.received)}</dd>
                      </div>
                      <div className="flex justify-between gap-1">
                        <dt className="text-ink/50">{past || isOverdue ? t("daily.due") : t("daily.probable")}</dt>
                        <dd className={`font-semibold ${d.due > 0 ? "text-coral" : "text-ink/40"}`}>{money(d.due)}</dd>
                      </div>
                      {d.offset !== null && d.offset <= 0 && (
                        <div className="flex justify-between gap-1">
                          <dt className="text-ink/50">{t("daily.cashIn")}</dt>
                          <dd className="font-semibold text-teal">{money(d.cashIn)}</dd>
                        </div>
                      )}
                    </dl>
                  )}
                </button>
              );
            })}
          </div>

          {/* The chosen day's orders */}
          <div className="border-t border-ink/10">
            <p className={`bg-paper/60 px-5 py-2 text-xs font-semibold uppercase tracking-wider ${current.offset === null ? "text-coral" : "text-teal"}`}>
              {dayName(current)} · {num(current.orders.length)}
            </p>
            {current.orders.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-ink/50">{t("daily.none")}</p>
            ) : (
              <ul className="divide-y divide-ink/[0.05]">
                {current.orders.slice(0, shown).map((order) => {
                  const customer = customers[order.customerId];
                  const due = dueAmount(order);
                  return (
                    <li key={order._id}>
                      <Link href={`/orders/${order._id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-teal/[0.03]">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${STATUS_STYLE[order.status]?.dot ?? "bg-ink/30"}`} />
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-2 text-sm">
                            <span className="font-mono font-semibold text-ink">{formatOrderNo(order)}</span>
                            <span className="truncate font-medium text-ink/80">{customer?.name ?? t("common.deletedCustomer")}</span>
                            {order.priority === "urgent" && (
                              <span className="shrink-0 rounded-full bg-coral px-1.5 py-px text-[10px] font-bold text-white">{t("priority.urgent")}</span>
                            )}
                          </p>
                          <p className="truncate text-xs text-ink/50">
                            {orderItems(order).map((i) => i.clothType).join(", ")} · {t(`status.${order.status}` as TranslationKey)}
                          </p>
                        </div>
                        <div className="text-right text-xs">
                          {current.offset === null && <p className="text-ink/60">{date(order.deliveryDate)}</p>}
                          {canSeeAmounts &&
                            (due > 0 ? (
                              <p className="font-semibold text-coral">{money(due)}</p>
                            ) : (
                              <p className="text-emerald-700">{t("orders.fullyPaid")}</p>
                            ))}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-ink/25" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {current.orders.length > shown && (
              <div className="border-t border-ink/[0.05] p-3">
                <button type="button" className={`${btnSecondary} w-full`} onClick={() => setShown((n) => n + PAGE_SIZE)}>
                  {t("daily.showMore", { n: current.orders.length - shown })}
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
