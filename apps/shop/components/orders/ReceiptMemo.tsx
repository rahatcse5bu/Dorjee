"use client";

import { ReactNode } from "react";
import { MeasurementValue } from "./MeasurementField";
import { OrderQr } from "./OrderQr";
import { Signature } from "./Signature";
import { TranslationKey, useI18n } from "../../lib/i18n";
import { Customer, dueAmount, formatOrderNo, Order, OrderItem, orderItems, orderPriceTotals, payable, priceParts } from "../../lib/orders";

export type ReceiptWidth = "80mm" | "58mm";

/** Dorjee's web address, printed at the foot of every memo. */
export const DORJEE_URL = "https://dorjee.shop";

/** Printable width of each roll: 80 mm paper prints 72 mm, 58 mm paper prints 48 mm. */
export const RECEIPT_PRINT_WIDTH_MM: Record<ReceiptWidth, number> = { "80mm": 72, "58mm": 48 };

/** How the customer copy shows the shop's Facebook page. */
export type FacebookMemo = "off" | "link" | "qr";

interface Shop {
  name: string;
  phone?: string;
  ownerPhone?: string;
  address?: string;
  facebookUrl?: string;
  facebookMemo?: FacebookMemo;
  signature?: string;
}

/** What to print for the shop's Facebook page, or null for nothing. */
export function facebookOnMemo(shop: Shop) {
  const url = shop.facebookUrl?.trim();
  if (!url || !shop.facebookMemo || shop.facebookMemo === "off") return null;
  // Short enough to read and type: facebook.com/yourshop
  return { url, label: url.replace(/^https?:\/\/(www\.|m\.)?/i, "").replace(/\/$/, ""), qr: shop.facebookMemo === "qr" };
}

/** Facebook's "f" mark. */
export function FacebookIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.32l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07" />
    </svg>
  );
}

/**
 * The memo for thermal receipt printers. Black and white only, since thermal
 * printers can't print colour and light tints come out as grey smudges.
 */
export function ReceiptMemo({
  order,
  customer,
  shop,
  width,
  slips,
  showCustomerCopy,
  trackLink,
}: {
  order: Order;
  customer: Customer | null;
  shop: Shop;
  width: ReceiptWidth;
  /** Items to print a workshop slip for; the customer copy always lists every item. */
  slips: OrderItem[];
  showCustomerCopy: boolean;
  /** Public order-status page; shown as a QR on the customer copy. */
  trackLink?: string | null;
}) {
  const { t, money, date, num, lang } = useI18n();
  // Letter-spacing breaks Bangla conjuncts apart, so it is for English only.
  const spaced = (wide: string) => (lang === "en" ? `uppercase ${wide}` : "");
  const items = orderItems(order);
  const split = orderPriceTotals(items);
  const due = dueAmount(order);
  const narrow = width === "58mm";
  const paidInFull = due === 0 && payable(order) > 0 && order.status !== "cancelled";
  const facebook = facebookOnMemo(shop);

  const rule = <div className="my-1.5 border-t border-dashed border-black" />;
  const cut = (
    <p className="my-1 flex items-center gap-1 text-[0.8em] text-black">
      <span>✂</span>
      <span className="flex-1 border-t border-dashed border-black" />
      <span className={spaced("tracking-widest")}>{t("memo.cutHere")}</span>
      <span className="w-3 border-t border-dashed border-black" />
    </p>
  );
  // On both copies, since they are cut apart.
  const madeWith = (
    <div className="mt-2 text-center text-[0.8em]">
      <p className={`text-black ${spaced("tracking-widest")}`}>{t("memo.madeWith")}</p>
      <p className="font-bold text-black">{DORJEE_URL}</p>
    </div>
  );
  const row = (label: ReactNode, value: ReactNode, strong = false) => (
    <div className={`flex justify-between gap-2 ${strong ? "font-bold" : ""}`}>
      <span>{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );

  const fabricLine = (item: OrderItem) => {
    const parts = [
      item.fabricSource ? t(item.fabricSource === "customer" ? "item.source.customer" : "item.source.shop") : null,
      item.fabric,
      item.color,
    ].filter(Boolean);
    return (
      <>
        {parts.length > 0 && <p className="text-[0.85em] text-black">{parts.join(" · ")}</p>}
        {item.styleNotes && <p className="text-[0.85em] text-black">{item.styleNotes}</p>}
      </>
    );
  };

  const heading = (copy: TranslationKey) => (
    <>
      <div className="text-center">
        <p className={`font-bold leading-tight text-black ${narrow ? "text-[1.25em]" : "text-[1.45em]"}`}>{shop.name}</p>
        {shop.address && <p className="text-black">{shop.address}</p>}
        {/* The customer copy shows both numbers, labelled; the workshop copy just the shop's. */}
        {copy === "memo.customerCopy" ? (
          <>
            {shop.phone && (
              <p className="text-black">
                {t("settings.shopPhone")}: <span className="font-bold">{shop.phone}</span>
              </p>
            )}
            {shop.ownerPhone && (
              <p className="text-black">
                {t("settings.ownerPhone")}: <span className="font-bold">{shop.ownerPhone}</span>
              </p>
            )}
          </>
        ) : (
          shop.phone && <p className="text-black">{shop.phone}</p>
        )}
      </div>
      <p className={`my-1.5 bg-black py-0.5 text-center text-[0.9em] font-bold text-white ${spaced("tracking-[0.2em]")}`}>{t(copy)}</p>
      {order.priority === "urgent" && (
        <p className={`mb-1.5 border-2 border-black py-0.5 text-center text-[1.15em] font-bold text-black ${spaced("tracking-[0.2em]")}`}>
          ⚡ {t("priority.urgent")} ⚡
        </p>
      )}
      <div className="flex items-end justify-between gap-2">
        <span className="text-[0.85em]">{t("memo.orderNo")}</span>
        <span className={`font-mono font-bold leading-none ${narrow ? "text-[1.5em]" : "text-[1.8em]"}`}>{formatOrderNo(order)}</span>
      </div>
      {rule}
      {row(t("orders.col.customer"), <span className="font-bold">{customer?.name ?? "—"}</span>)}
      {row(t("common.phone"), customer?.phone ?? "—")}
      {row(t("memo.date"), date(order.createdAt))}
      {row(t("memo.delivery"), <span className="font-bold">{date(order.deliveryDate)}</span>)}
      {rule}
    </>
  );

  return (
    <div
      className="receipt bg-white leading-snug text-black"
      style={{
        width: `${RECEIPT_PRINT_WIDTH_MM[width]}mm`,
        fontSize: narrow ? "10.5px" : "12px",
        // Monospace for Latin text; Bangla falls through to the app's Bangla font
        // instead of whatever monospace fallback the system has.
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, var(--font-bengali), monospace",
      }}
    >
      {showCustomerCopy && (
        <>
          {heading("memo.customerCopy")}
          {items.map((item, index) => (
            <div key={index} className="py-0.5">
              <div className="flex justify-between gap-2">
                <span className="font-bold">
                  {num(index + 1)}. {item.clothType}
                </span>
                <span className="font-bold">{money(item.price * item.quantity)}</span>
              </div>
              <p className="text-[0.85em] text-black">
                {num(item.quantity)} × {money(item.price)}
              </p>
              {priceParts(item).fabric > 0 && (
                <p className="text-[0.85em] text-black">
                  {t("price.making")} {money(priceParts(item).making)} + {t("price.fabricShort")} {money(priceParts(item).fabric)}
                  {priceParts(item).fabricQty && priceParts(item).fabricRate !== undefined
                    ? ` (${t("price.yardsAt", { qty: num(priceParts(item).fabricQty!), rate: money(priceParts(item).fabricRate!) })})`
                    : ""}
                </p>
              )}
              {fabricLine(item)}
            </div>
          ))}
          {rule}
          {split.fabric > 0 && row(t("price.totalMaking"), money(split.making))}
          {split.fabric > 0 && row(t("price.totalFabric"), money(split.fabric))}
          {row(t("orderForm.subtotal"), money(order.amount))}
          {(order.discount ?? 0) > 0 && row(t("orderForm.discount").replace(" (৳)", ""), `−${money(order.discount ?? 0)}`)}
          {row(t("orderForm.payable"), money(payable(order)), true)}
          {row(t("orders.paid"), money(order.paidAmount ?? 0))}
          <div className={`mt-1 flex justify-between gap-2 bg-black px-1.5 py-1 font-bold text-white ${narrow ? "text-[1.15em]" : "text-[1.3em]"}`}>
            <span>{t("orderForm.due")}</span>
            <span>{money(due)}</span>
          </div>
          {paidInFull && (
            <p className={`mx-auto mt-2 w-fit border-2 border-black px-3 py-0.5 text-center text-[1.2em] font-bold text-black ${spaced("tracking-[0.25em]")}`}>
              {t("memo.paid")}
            </p>
          )}
          {order.notes && (
            <p className="mt-2 text-black">
              <span className="font-bold">{t("common.notes")}:</span> {order.notes}
            </p>
          )}
          {trackLink && (
            <div className="mt-2 flex flex-col items-center gap-1">
              <OrderQr url={trackLink} size={narrow ? "26mm" : "30mm"} />
              <p className="text-center text-[0.9em] font-bold text-black">{t("memo.scan")}</p>
            </div>
          )}
          {facebook && (
            <div className="mt-2 flex flex-col items-center gap-0.5 text-center text-black">
              {facebook.qr && <OrderQr url={facebook.url} size={narrow ? "22mm" : "26mm"} />}
              <p className="flex items-center gap-1 text-[0.9em] font-bold">
                <FacebookIcon className="h-3 w-3" />
                {t("memo.facebook")}
              </p>
              <p className="break-all text-[0.85em]">{facebook.label}</p>
            </div>
          )}
          <p className="mt-2 text-center text-[0.85em] text-black">{t("memo.thanks")}</p>
          {shop.signature && <Signature path={shop.signature} className="mx-auto mt-3 block text-black" style={{ width: "34mm", height: "11mm" }} />}
          <p className={`mx-auto ${shop.signature ? "mt-0.5" : "mt-5"} w-3/4 border-t border-black pt-0.5 text-center text-[0.85em] text-black`}>{t("memo.signature")}</p>
          {madeWith}

          {slips.length > 0 && cut}
        </>
      )}

      {slips.length > 0 && (
      <>
      {heading("memo.tailorCopy")}
      {slips.map((item, index) => {
        const measurements = Object.entries(item.measurements ?? {});
        return (
          <div key={index}>
            {index > 0 && cut}
            <div className="mb-1.5 border border-black p-1.5">
              <p className="mb-0.5 flex justify-between gap-1 border-b border-dashed border-black pb-0.5 text-[0.8em] text-black">
                <span className={spaced("tracking-wider")}>{t("memo.tailorCopy")}</span>
                <span className="font-bold">
                  {t("memo.orderNo")} {formatOrderNo(order)}
                </span>
              </p>
              <p className="flex justify-between gap-2 font-bold text-black">
                <span className={`min-w-0 ${narrow ? "text-[1.1em]" : "text-[1.2em]"}`}>
                  {item.clothType}{" "}
                  <span className="text-[0.8em] font-normal">
                    ({customer?.name ?? "—"}, {customer?.phone ?? "—"})
                  </span>
                </span>
                {item.quantity > 1 && <span className="shrink-0 bg-black px-1.5 text-white">× {num(item.quantity)}</span>}
              </p>
              {fabricLine(item)}
            {item.measurementType && (
              <p className="text-[0.9em] font-bold text-black">
                {t("mtype.label")}: {t(item.measurementType === "ready" ? "mtype.ready" : "mtype.taken")}
              </p>
            )}
              {measurements.length > 0 && (
                <div className={`mt-1 grid gap-x-2 gap-y-0.5 ${narrow ? "grid-cols-2" : "grid-cols-3"}`}>
                  {measurements.map(([label, value]) => (
                    <div key={label} className="flex justify-between gap-1 border-b border-dotted border-black">
                      {/* A long name wraps rather than being cut short; the value never splits. */}
                      <span className="min-w-0 break-words">{label}</span>
                      <span className="shrink-0 whitespace-nowrap font-bold">
                        <MeasurementValue value={value} />
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })}
      {order.notes && (
        <p className="text-black">
          <span className="font-bold">{t("common.notes")}:</span> {order.notes}
        </p>
      )}
      {madeWith}
      </>
      )}
    </div>
  );
}
