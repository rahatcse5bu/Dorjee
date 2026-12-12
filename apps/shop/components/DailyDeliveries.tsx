"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUpRight, CalendarClock } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { Customer, daysUntilDelivery, dueAmount, OPEN_STATUSES, Order, payable } from "../lib/orders";
import {
  addOrderTotals,
  DAILY_PAGE_SIZE,
  DailyOrderList,
  DAY_MS,
  formatDayName,
  formatShortDayDate,
  localDayOffset,
  parseLocalDate,
  startOfToday,
  toLocalDateInput,
} from "./DailyOrderList";
import { cardClass, Skeleton } from "./ui";

/** Yesterday through six days ahead. */
const FIRST_DAY = -1;
const LAST_DAY = 6;
const OVERDUE = "overdue";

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

/**
 * Deliveries day by day (overdue, yesterday, today, tomorrow and on, plus any picked date),
 * with the bill, what's already paid, what's still due and the cash taken that day.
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
  const { t, money, num, lang } = useI18n();
  const [selected, setSelected] = useState("0");
  const [pickedDate, setPickedDate] = useState("");
  const [shown, setShown] = useState(DAILY_PAGE_SIZE);
  const strip = useRef<HTMLDivElement>(null);

  // Start the strip at yesterday so today is in view on a phone.
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[data-day="-1"]');
    if (strip.current && el) strip.current.scrollLeft = el.offsetLeft - strip.current.offsetLeft - 20;
  }, [loading]);

  const customOffset = useMemo(() => {
    if (!pickedDate) return null;
    const parsed = parseLocalDate(pickedDate);
    if (!parsed) return null;
    const offset = Math.round((parsed.getTime() - startOfToday().getTime()) / DAY_MS);
    return offset < FIRST_DAY || offset > LAST_DAY ? offset : null;
  }, [pickedDate]);

  const days = useMemo(() => {
    const blank = (key: string, offset: number | null): DayTotals => ({ key, offset, orders: [], delivered: 0, bill: 0, received: 0, due: 0, cashIn: 0 });
    const overdue = blank(OVERDUE, null);
    const byOffset = new Map<number, DayTotals>();
    for (let i = FIRST_DAY; i <= LAST_DAY; i++) byOffset.set(i, blank(String(i), i));
    if (customOffset !== null) byOffset.set(customOffset, blank(String(customOffset), customOffset));

    const add = (bucket: DayTotals, order: Order) => {
      addOrderTotals(bucket, order);
      if (order.status === "delivered") bucket.delivered += 1;
    };

    const todayStart = startOfToday();
    for (const order of orders) {
      if (order.status === "cancelled") continue;
      // Cash taken that day counts every payment, whatever the order's delivery date.
      for (const p of order.payments ?? []) {
        const paidOffset = localDayOffset(p.paidAt, todayStart);
        const paidBucket = paidOffset !== null && paidOffset <= 0 ? byOffset.get(paidOffset) : undefined;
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

    const standardDays = Array.from({ length: LAST_DAY - FIRST_DAY + 1 }, (_, i) => byOffset.get(FIRST_DAY + i)!);
    const extraDay = customOffset !== null ? [byOffset.get(customOffset)!] : [];
    return [...(overdue.orders.length ? [overdue] : []), ...standardDays, ...extraDay];
  }, [orders, customOffset]);

  const upcoming = days.filter((d) => d.offset !== null && d.offset >= 0 && d.offset <= LAST_DAY);
  const expectedWeek = upcoming.reduce((s, d) => s + d.due, 0) + (days.find((d) => d.key === OVERDUE)?.due ?? 0);
  const today = days.find((d) => d.offset === 0);
  const current = days.find((d) => d.key === selected) ?? today ?? days[0];

  function onDatePick(iso: string) {
    setPickedDate(iso);
    if (!iso) {
      setSelected("0");
      setShown(DAILY_PAGE_SIZE);
      return;
    }
    const parsed = parseLocalDate(iso);
    if (!parsed) return;
    const offset = Math.round((parsed.getTime() - startOfToday().getTime()) / DAY_MS);
    setSelected(String(offset));
    setShown(DAILY_PAGE_SIZE);
  }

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
        <div className="flex items-center gap-2">
          <input
            type="date"
            aria-label={t("daily.pickDate")}
            value={pickedDate || (current.offset !== null ? toLocalDateInput(new Date(startOfToday().getTime() + current.offset * DAY_MS)) : "")}
            onChange={(e) => onDatePick(e.target.value)}
            className="rounded-lg border border-ink/15 bg-white px-2.5 py-1 text-xs text-ink focus:border-teal/50 focus:outline-none focus:ring-2 focus:ring-teal/15"
          />
          <Link href="/orders" className="inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline">
            {t("dash.viewAll")}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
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
                    if (d.offset === null || (d.offset >= FIRST_DAY && d.offset <= LAST_DAY)) setPickedDate("");
                    setShown(DAILY_PAGE_SIZE);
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
                    <span className="leading-tight">{formatDayName(d.offset, lang, t)}</span>
                  </p>
                  <p className="text-[11px] text-ink/45">{formatShortDayDate(d.offset, lang, t)}</p>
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

          <DailyOrderList
            title={`${formatDayName(current.offset, lang, t)} · ${num(current.orders.length)}`}
            accentClass={current.offset === null ? "text-coral" : "text-teal"}
            orders={current.orders}
            customers={customers}
            canSeeAmounts={canSeeAmounts}
            emptyText={t("daily.none")}
            showDeliveryDate={current.offset === null}
            shown={shown}
            onShowMore={() => setShown((n) => n + DAILY_PAGE_SIZE)}
          />
        </>
      )}
    </div>
  );
}
