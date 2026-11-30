"use client";

import { Ruler, Smartphone, Zap } from "lucide-react";
import { useI18n } from "../../lib/i18n";
import { daysUntilDelivery, hasFabricDetails, OPEN_STATUSES, Order, OrderItem, ORDER_STATUSES, priceParts } from "../../lib/orders";
import { StatusBadge } from "../ui";

export function DeliveryLabel({ order }: { order: Order }) {
  const { t, date } = useI18n();
  const days = daysUntilDelivery(order);
  if (days === null) return <span className="text-ink/35">{t("common.noDate")}</span>;
  const open = OPEN_STATUSES.includes(order.status);
  const overdue = open && days < 0;
  const soon = open && days >= 0 && days <= 2;
  const relative =
    days === 0 ? t("common.today") : days === 1 ? t("common.tomorrow") : days > 1 ? t("common.inDays", { n: days }) : t("common.daysLate", { n: -days });
  return (
    <span className="flex flex-col">
      <span className={overdue ? "font-semibold text-coral" : "text-ink/80"}>{date(order.deliveryDate)}</span>
      {open && (
        <span className={`text-xs ${overdue ? "text-coral" : soon ? "font-medium text-amber-700" : "text-ink/45"}`}>
          {relative}
        </span>
      )}
    </span>
  );
}

export function StatusSelect({ order, onChange }: { order: Order; onChange: (status: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="relative inline-flex">
      <StatusBadge status={order.status} />
      <select
        aria-label={t("order.changeStatus")}
        className="absolute inset-0 cursor-pointer opacity-0"
        value={order.status}
        onChange={(e) => onChange(e.target.value)}
      >
        {ORDER_STATUSES.map((s) => (
          <option key={s} value={s}>
            {t(`status.${s}`)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Fabric source, fabric, colour and style notes for one order item. */
export function ItemFabricDetails({ item, variant = "screen" }: { item: OrderItem; variant?: "screen" | "print" }) {
  const { t } = useI18n();
  if (!hasFabricDetails(item)) return null;
  const pill = variant === "print" ? "border border-ink/30 px-2 py-0.5" : "bg-paper px-2.5 py-1";
  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink/75">
        {item.fabricSource && (
          <span className={`rounded-md font-semibold ${pill} ${variant === "screen" ? "text-teal" : ""}`}>
            {t(item.fabricSource === "customer" ? "item.source.customer" : "item.source.shop")}
          </span>
        )}
        {item.fabric && (
          <span className={`rounded-md ${pill}`}>
            {t("item.fabric")}: <span className="font-semibold text-ink">{item.fabric}</span>
          </span>
        )}
        {(item.color || item.colorHex) && (
          <span className={`inline-flex items-center gap-1.5 rounded-md ${pill}`}>
            {item.colorHex && (
              <span className="h-3 w-3 rounded-full border border-ink/20" style={{ backgroundColor: item.colorHex }} />
            )}
            {t("item.color")}: <span className="font-semibold text-ink">{item.color || item.colorHex}</span>
          </span>
        )}
      </div>
      {item.styleNotes && (
        <p className="text-xs text-ink/70">
          <span className="font-semibold">{t("item.styleNotes")}:</span> {item.styleNotes}
        </p>
      )}
    </div>
  );
}

/** Marks orders the customer placed from the customer app. */
export function FromCustomerBadge({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  return (
    <span
      title={t("app.fromCustomer")}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 ring-1 ring-inset ring-violet-200"
    >
      <Smartphone className="h-3 w-3" />
      {!compact && t("app.fromCustomer")}
    </span>
  );
}

/**
 * An item's price per piece split into making charge and fabric, e.g.
 * "Making charge ৳500 + Fabric ৳750 (3 yd × ৳250)". Nothing for items without a fabric price.
 */
export function PriceBreakdown({ item, className = "" }: { item: OrderItem; className?: string }) {
  const { t, money, num } = useI18n();
  const parts = priceParts(item);
  if (parts.fabric <= 0) return null;
  return (
    <p className={`text-xs text-ink/60 ${className}`}>
      {t("price.making")} {money(parts.making)} + {t("price.fabricShort")} {money(parts.fabric)}
      {parts.fabricQty && parts.fabricRate !== undefined ? (
        <span className="text-ink/45"> ({t("price.yardsAt", { qty: num(parts.fabricQty), rate: money(parts.fabricRate) })})</span>
      ) : null}
    </p>
  );
}

/** Red flag for urgent orders. */
export function UrgentBadge({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  return (
    <span
      title={t("priority.urgent")}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-coral px-2 py-0.5 text-[11px] font-bold text-white shadow-sm"
    >
      <Zap className="h-3 w-3 fill-current" />
      {!compact && t("priority.urgent")}
    </span>
  );
}

/** Normal / Urgent switch for an order. */
export function PriorityToggle({ value, onChange }: { value: "normal" | "urgent"; onChange: (value: "normal" | "urgent") => void }) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-ink/[0.05] p-1" role="radiogroup" aria-label={t("order.priority")}>
      {(["normal", "urgent"] as const).map((option) => {
        const on = value === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
              on ? (option === "urgent" ? "bg-coral text-white shadow-sm" : "bg-white text-ink shadow-sm") : "text-ink/55 hover:text-ink"
            }`}
          >
            {option === "urgent" && <Zap className={`h-3.5 w-3.5 ${on ? "fill-current" : ""}`} />}
            {t(option === "urgent" ? "priority.urgent" : "priority.normal")}
          </button>
        );
      })}
    </div>
  );
}

/** Tag for where an item's measurements came from: নেওয়া মাপ or তৈরি মাপ. */
export function MeasurementTypeTag({ item, variant = "screen" }: { item: OrderItem; variant?: "screen" | "print" }) {
  const { t } = useI18n();
  if (!item.measurementType) return null;
  const ready = item.measurementType === "ready";
  const style =
    variant === "print"
      ? "border border-ink/40 text-ink"
      : ready
        ? "bg-brass/[0.12] text-[#8a5f28]"
        : "bg-teal/[0.08] text-teal";
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold ${style}`}>
      <Ruler className="h-3 w-3" />
      {t(ready ? "mtype.ready" : "mtype.taken")}
    </span>
  );
}
