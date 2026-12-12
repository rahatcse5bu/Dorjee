"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, ClipboardList } from "lucide-react";
import { useI18n } from "../lib/i18n";
import { Customer, Order } from "../lib/orders";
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

const DAYS_SHOWN = 7;

interface OrderDayTotals {
  key: string;
  offset: number;
  orders: Order[];
  bill: number;
  received: number;
  due: number;
}

/**
 * Orders taken day by day (today, yesterday and earlier, plus any picked date),
 * with order count, bill, received and due totals. Clicking a day lists its orders.
 */
export function DailyOrders({
  orders,
  customers,
  loading,
  canSeeAmounts,
}: {
  orders: Order[];
  customers: Record<string, Customer>;
  loading: boolean;
  canSeeAmounts: boolean;
}) {
  const { t, money, num, lang } = useI18n();
  const [selectedOffset, setSelectedOffset] = useState(0);
  const [pickedDate, setPickedDate] = useState("");
  const [shown, setShown] = useState(DAILY_PAGE_SIZE);

  const { days, weekCount, weekBill } = useMemo(() => {
    const today = startOfToday();
    const blank = (offset: number): OrderDayTotals => ({ key: String(offset), offset, orders: [], bill: 0, received: 0, due: 0 });
    const byOffset = new Map<number, OrderDayTotals>();
    for (let i = 0; i > -DAYS_SHOWN; i--) byOffset.set(i, blank(i));

    // Include a picked date outside the 7-day window so its card appears in the strip.
    if (selectedOffset <= -DAYS_SHOWN || selectedOffset > 0) {
      byOffset.set(selectedOffset, blank(selectedOffset));
    }

    for (const order of orders) {
      if (order.status === "cancelled" || !order.createdAt) continue;
      const offset = localDayOffset(order.createdAt, today);
      if (offset === null) continue;
      const bucket = byOffset.get(offset);
      if (bucket) addOrderTotals(bucket, order);
    }

    for (const d of byOffset.values()) {
      d.orders.sort((a, b) => (b.orderNo ?? 0) - (a.orderNo ?? 0));
    }

    const fixedDays = Array.from({ length: DAYS_SHOWN }, (_, idx) => byOffset.get(-idx)!);
    const extra = selectedOffset <= -DAYS_SHOWN || selectedOffset > 0 ? [byOffset.get(selectedOffset)!] : [];
    return {
      days: [...fixedDays, ...extra],
      weekCount: fixedDays.reduce((s, d) => s + d.orders.length, 0),
      weekBill: fixedDays.reduce((s, d) => s + d.bill, 0),
    };
  }, [orders, selectedOffset]);

  const today = days[0];
  const current = days.find((d) => d.offset === selectedOffset) ?? today;
  const maxDate = toLocalDateInput(startOfToday());

  function onDatePick(iso: string) {
    setPickedDate(iso);
    if (!iso) {
      setSelectedOffset(0);
      setShown(DAILY_PAGE_SIZE);
      return;
    }
    const parsed = parseLocalDate(iso);
    if (!parsed) return;
    const offset = Math.round((parsed.getTime() - startOfToday().getTime()) / DAY_MS);
    setSelectedOffset(offset);
    setShown(DAILY_PAGE_SIZE);
  }

  const dayDate = (offset: number) => {
    const label = formatShortDayDate(offset, lang, t);
    if (offset === selectedOffset && (offset <= -DAYS_SHOWN || offset > 0)) {
      const locale = lang === "bn" ? "bn-BD" : "en-US";
      return new Date(startOfToday().getTime() + offset * DAY_MS).toLocaleDateString(locale, { day: "numeric", month: "short", year: "2-digit" });
    }
    return label;
  };

  return (
    <div className={`${cardClass} overflow-hidden`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ink/10 px-5 py-3.5">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <ClipboardList className="h-4 w-4 text-teal" />
            {t("dailyOrders.title")}
          </h2>
          {!loading && (
            <p className="mt-0.5 text-xs text-ink/50">
              {t("dailyOrders.todaySummary")}{" "}
              <span className="font-semibold text-ink">
                {canSeeAmounts ? t("dailyOrders.countValue", { n: num(today.orders.length), amount: money(today.bill) }) : num(today.orders.length)}
              </span>
              {" · "}
              {t("dailyOrders.weekSummary")}{" "}
              <span className="font-semibold text-ink">
                {canSeeAmounts ? t("dailyOrders.countValue", { n: num(weekCount), amount: money(weekBill) }) : num(weekCount)}
              </span>
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            max={maxDate}
            aria-label={t("daily.pickDate")}
            value={pickedDate}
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
          <div className="flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 py-4" role="tablist" aria-label={t("dailyOrders.title")}>
            {days.map((d) => {
              const active = d.offset === current.offset;
              return (
                <button
                  key={d.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedOffset(d.offset);
                    setPickedDate(d.offset <= -DAYS_SHOWN || d.offset > 0 ? pickedDate : "");
                    setShown(DAILY_PAGE_SIZE);
                  }}
                  className={`w-[150px] shrink-0 snap-start rounded-xl border p-3 text-left transition ${
                    active ? "border-teal bg-teal/[0.06] ring-2 ring-teal/20" : "border-ink/10 hover:border-ink/25"
                  }`}
                >
                  <p className={`text-sm font-semibold leading-tight ${d.offset === 0 ? "text-teal" : "text-ink"}`}>
                    {formatDayName(d.offset, lang, t)}
                  </p>
                  <p className="text-[11px] text-ink/45">{dayDate(d.offset)}</p>
                  <p className="mt-2 text-2xl font-bold leading-none text-ink">{num(d.orders.length)}</p>
                  <p className="mt-0.5 text-[11px] text-ink/50">{t("dailyOrders.orders")}</p>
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
                        <dt className="text-ink/50">{t("daily.due")}</dt>
                        <dd className={`font-semibold ${d.due > 0 ? "text-coral" : "text-ink/40"}`}>{money(d.due)}</dd>
                      </div>
                    </dl>
                  )}
                </button>
              );
            })}
          </div>

          <DailyOrderList
            title={`${formatDayName(current.offset, lang, t)} · ${num(current.orders.length)}`}
            orders={current.orders}
            customers={customers}
            canSeeAmounts={canSeeAmounts}
            emptyText={t("dailyOrders.none")}
            showDeliveryDate
            shown={shown}
            onShowMore={() => setShown((n) => n + DAILY_PAGE_SIZE)}
          />
        </>
      )}
    </div>
  );
}
