"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { TranslationKey, useI18n } from "../lib/i18n";
import { Customer, dueAmount, formatOrderNo, Order, orderItems, payable, STATUS_STYLE } from "../lib/orders";
import { btnSecondary } from "./ui";

export const DAY_MS = 86_400_000;
export const DAILY_PAGE_SIZE = 20;

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Local calendar day offset from today (0 = today, -1 = yesterday, 1 = tomorrow). */
export function localDayOffset(value: string | Date, today = startOfToday()): number | null {
  const d = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / DAY_MS);
}

/** Parses YYYY-MM-DD as local midnight (never UTC). */
export function parseLocalDate(isoDay: string): Date | null {
  const [y, m, d] = isoDay.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function toLocalDateInput(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function formatDayName(offset: number | null, lang: string, t: (key: TranslationKey) => string): string {
  if (offset === null) return t("dash.group.overdue");
  if (offset === -1) return t("daily.yesterday");
  if (offset === 0) return t("common.today");
  if (offset === 1) return t("common.tomorrow");
  if (offset === 2) return t("daily.dayAfter");
  const locale = lang === "bn" ? "bn-BD" : "en-US";
  return new Date(startOfToday().getTime() + offset * DAY_MS).toLocaleDateString(locale, { weekday: "long" });
}

export function formatShortDayDate(offset: number | null, lang: string, t: (key: TranslationKey) => string): string {
  if (offset === null) return t("daily.earlier");
  const locale = lang === "bn" ? "bn-BD" : "en-US";
  return new Date(startOfToday().getTime() + offset * DAY_MS).toLocaleDateString(locale, { day: "numeric", month: "short" });
}

export function addOrderTotals(bucket: { orders: Order[]; bill: number; received: number; due: number }, order: Order) {
  bucket.orders.push(order);
  const total = payable(order);
  bucket.bill += total;
  bucket.received += Math.min(order.paidAmount ?? 0, total);
  bucket.due += dueAmount(order);
}

/** Expandable list of orders for a selected day, shared by DailyOrders and DailyDeliveries. */
export function DailyOrderList({
  title,
  accentClass = "text-teal",
  orders,
  customers,
  canSeeAmounts,
  emptyText,
  showDeliveryDate = false,
  shown,
  onShowMore,
}: {
  title: string;
  accentClass?: string;
  orders: Order[];
  customers: Record<string, Customer>;
  canSeeAmounts: boolean;
  emptyText: string;
  showDeliveryDate?: boolean;
  shown: number;
  onShowMore: () => void;
}) {
  const { t, money, date } = useI18n();

  return (
    <div className="border-t border-ink/10">
      <p className={`bg-paper/60 px-5 py-2 text-xs font-semibold uppercase tracking-wider ${accentClass}`}>{title}</p>
      {orders.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-ink/50">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-ink/[0.05]">
          {orders.slice(0, shown).map((order) => {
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
                    {showDeliveryDate && <p className="text-ink/60">{date(order.deliveryDate)}</p>}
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
      {orders.length > shown && (
        <div className="border-t border-ink/[0.05] p-3">
          <button type="button" className={`${btnSecondary} w-full`} onClick={onShowMore}>
            {t("daily.showMore", { n: orders.length - shown })}
          </button>
        </div>
      )}
    </div>
  );
}
