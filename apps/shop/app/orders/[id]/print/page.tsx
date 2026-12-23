"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, Check, MapPin, Phone, Printer, Ruler, Scissors, Truck, UserRound, Zap } from "lucide-react";
import { ItemFabricDetails, MeasurementTypeTag, PriceBreakdown } from "../../../../components/orders/OrderBits";
import { OrderQr, trackUrl } from "../../../../components/orders/OrderQr";
import { Signature } from "../../../../components/orders/Signature";
import { DORJEE_URL, FacebookIcon, FacebookMemo, facebookOnMemo, ReceiptMemo, ReceiptWidth } from "../../../../components/orders/ReceiptMemo";
import { MeasurementValue } from "../../../../components/orders/MeasurementField";
import { btnPrimary, btnSecondary } from "../../../../components/ui";
import { apiRequest } from "../../../../lib/api";
import { useI18n } from "../../../../lib/i18n";
import { Customer, dueAmount, formatOrderNo, Order, orderItems, orderPriceTotals, payable } from "../../../../lib/orders";
import { usePermissions } from "../../../../lib/permissions";
import { useSession } from "../../../../lib/session";

interface Shop {
  name: string;
  ownerName?: string;
  phone?: string;
  ownerPhone?: string;
  address?: string;
  facebookUrl?: string;
  facebookMemo?: FacebookMemo;
  signature?: string;
}

type Sheet = "a4" | "a5";
type Paper = Sheet | ReceiptWidth;
const PAPERS: Paper[] = ["a4", "a5", "80mm", "58mm"];
/**
 * Sheet sizes in mm. The memo is laid out `layout` mm wide, then zoomed to the
 * printable width: A4 prints at full size; A5 is laid out a little narrower so
 * its text stays readable (about 85% of A4) instead of a plain half-size copy.
 */
const SHEETS: Record<Sheet, { width: number; height: number; margin: number; layout: number }> = {
  a4: { width: 210, height: 297, margin: 8, layout: 194 },
  a5: { width: 148, height: 210, margin: 6, layout: 160 },
};
const isSheet = (paper: Paper): paper is Sheet => paper in SHEETS;
const PAPER_KEY = "dorjee_memo_paper";
const INK_KEY = "dorjee_memo_ink_saver";
const PX_PER_MM = 96 / 25.4;
/** Smallest print zoom used to fit a memo on one sheet; below this it prints on two. */
const MIN_ZOOM = 0.8;

// One accent per garment on the workshop copy, so tailors can tell items apart at a glance.
const ACCENTS = [
  { bar: "bg-teal", soft: "bg-teal/[0.07]", text: "text-teal", ring: "ring-teal/25" },
  { bar: "bg-coral", soft: "bg-coral/[0.07]", text: "text-coral", ring: "ring-coral/25" },
  { bar: "bg-brass", soft: "bg-brass/[0.09]", text: "text-brass", ring: "ring-brass/30" },
  { bar: "bg-violet-600", soft: "bg-violet-600/[0.07]", text: "text-violet-700", ring: "ring-violet-600/25" },
];

export default function PrintMemoPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id ?? "";
  const { t, money, date, num, lang } = useI18n();
  const { token, shopId } = useSession();
  const { can } = usePermissions();
  const canSeeAmounts = can("payments");
  // What the user unticked; everything prints by default. Items are by position in the order.
  const [skipCustomerCopy, setSkipCustomerCopy] = useState(false);
  const [skippedItems, setSkippedItems] = useState<number[]>([]);
  const showCustomerCopy = canSeeAmounts && !skipCustomerCopy;
  const [order, setOrder] = useState<Order | null>(null);
  // Public status page for the QR on the customer copy (only for staff who may see amounts).
  const [trackLink, setTrackLink] = useState<string | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [failed, setFailed] = useState(false);
  // A4 or A5 sheet, or a roll for a thermal receipt printer; the shop's last choice is remembered.
  const [paper, setPaper] = useState<Paper>("a4");
  const receiptRef = useRef<HTMLDivElement>(null);
  const [receiptMm, setReceiptMm] = useState(200);
  const memoRef = useRef<HTMLDivElement>(null);
  // Print zoom: the sheet's scale, times a little more to fit a slightly-too-long memo on one sheet.
  const [memoZoom, setMemoZoom] = useState(1);
  // Ink saver: the A4/A5 memo in black on white (receipts already are); remembered like the paper.
  const [inkSaver, setInkSaver] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(PAPER_KEY) as Paper | null;
    if (saved && PAPERS.includes(saved)) setPaper(saved);
    setInkSaver(window.localStorage.getItem(INK_KEY) === "1");
  }, []);

  function choosePaper(next: Paper) {
    setPaper(next);
    window.localStorage.setItem(PAPER_KEY, next);
  }

  function chooseInk(next: boolean) {
    setInkSaver(next);
    window.localStorage.setItem(INK_KEY, next ? "1" : "0");
  }

  // A receipt prints as one strip: the page is exactly as long as the receipt.
  useEffect(() => {
    const el = receiptRef.current;
    if (!el) return;
    const measure = () => setReceiptMm(Math.ceil(el.getBoundingClientRect().height / PX_PER_MM) + 8);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [paper, order, shop]);

  // Fits the memo on one sheet when it is only a little too long. On screen
  // the memo is exactly as wide as the printed area, so its height here is its
  // printed height. Below MIN_ZOOM the text gets too small to read, so a long
  // order prints at full size over two sheets instead (breaking between slips).
  useEffect(() => {
    if (!isSheet(paper)) return;
    const el = memoRef.current;
    if (!el) return;
    const sheet = SHEETS[paper];
    const scale = (sheet.width - 2 * sheet.margin) / sheet.layout;
    const measure = () => {
      const natural = el.scrollHeight * scale;
      const printable = (sheet.height - 2 * sheet.margin - 2) * PX_PER_MM; // inside the margins, with a little slack
      const fit = natural > 0 ? printable / natural : 1;
      setMemoZoom(scale * (fit >= 1 ? 1 : fit >= MIN_ZOOM ? Math.floor(fit * 100) / 100 : 1));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [paper, order, customer, shop, showCustomerCopy, lang]);

  useEffect(() => {
    void (async () => {
      try {
        const loaded = await apiRequest<Order>(`/shops/${shopId}/orders/${orderId}`, {}, token);
        const [customerResult, shopResult] = await Promise.all([
          apiRequest<Customer>(`/shops/${shopId}/customers/${loaded.customerId}`, {}, token).catch(() => null),
          apiRequest<Shop>(`/shops/${shopId}`, {}, token),
        ]);
        setOrder(loaded);
        setCustomer(customerResult);
        setShop(shopResult);
        if (canSeeAmounts) {
          apiRequest<{ token: string }>(`/shops/${shopId}/orders/${orderId}/track-link`, { method: "POST" }, token)
            .then(({ token: code }) => setTrackLink(trackUrl(code)))
            .catch(() => setTrackLink(null)); // The memo prints without a QR rather than failing.
        }
      } catch {
        setFailed(true);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  if (failed) {
    return <p className="p-8 text-center text-ink/60">{t("order.notFound")}</p>;
  }
  if (!order || !shop) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-teal/20 border-t-teal" />
      </div>
    );
  }

  const items = orderItems(order);
  const slips = items.map((item, index) => ({ item, index })).filter(({ index }) => !skippedItems.includes(index));
  const nothingToPrint = !showCustomerCopy && slips.length === 0;
  const split = orderPriceTotals(items);
  const due = dueAmount(order);
  const paidInFull = due === 0 && payable(order) > 0 && order.status !== "cancelled";
  const facebook = facebookOnMemo(shop);

  /** The coloured band across the top of each copy. */
  // Customer copy: a solid teal band. Workshop copy: the same teal as a light
  // tint, so the two copies are clearly different at a glance.
  const HEADER = {
    solid: {
      band: "bg-gradient-to-br from-teal via-[#146f79] to-[#0f4250] text-white",
      deco: "text-white/10",
      badge: "bg-white/15 ring-white/30 text-white",
      name: "text-white",
      sub: "text-white/80",
      pill: "bg-white text-teal",
      label: "text-white/70",
      number: "text-white",
    },
    soft: {
      band: "bg-gradient-to-br from-teal/[0.22] via-teal/[0.12] to-teal/[0.05] text-[#0f4250] ring-1 ring-inset ring-teal/15",
      deco: "text-teal/20",
      badge: "bg-teal text-white ring-teal/40",
      name: "text-[#0f4250]",
      sub: "text-[#0f4250]/70",
      pill: "bg-teal text-white",
      label: "text-teal/80",
      number: "text-[#0f4250]",
    },
  } as const;

  const header = (copyLabel: string, tone: keyof typeof HEADER) => {
    const c = HEADER[tone];
    return (
      <div className={`relative overflow-hidden px-4 py-2 ${c.band}`}>
        {/* Decorative thread loops and scissors */}
        <svg className={`memo-deco pointer-events-none absolute -right-6 -top-8 h-40 w-40 ${c.deco}`} viewBox="0 0 100 100" fill="none" aria-hidden>
          <circle cx="50" cy="50" r="40" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 5" />
          <circle cx="50" cy="50" r="28" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 4" />
        </svg>
        <Scissors className={`memo-deco pointer-events-none absolute bottom-2 right-40 h-14 w-14 -rotate-12 ${c.deco}`} aria-hidden />

        <div className="relative flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-lg font-bold ring-1 ${c.badge}`}>
              {shop.name.trim()[0]?.toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className={`text-xl font-bold leading-tight ${c.name}`}>{shop.name}</p>
              {/* Address and both numbers, labelled (so the customer knows whom they are calling), on one line. */}
              <p className={`mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] ${c.sub}`}>
                {shop.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {shop.address}
                  </span>
                )}
                {shop.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    {t("settings.shopPhone")}: <span className={`font-semibold ${c.name}`}>{shop.phone}</span>
                  </span>
                )}
                {shop.ownerPhone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" />
                    {t("settings.ownerPhone")}: <span className={`font-semibold ${c.name}`}>{shop.ownerPhone}</span>
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <span className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] ${c.pill}`}>{copyLabel}</span>
            <p className={`mt-1 text-[9px] uppercase tracking-wider ${c.label}`}>{t("memo.orderNo")}</p>
            <p className={`font-mono text-xl font-bold leading-none ${c.number}`}>{formatOrderNo(order)}</p>
            {order.priority === "urgent" && (
              <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-coral px-2 py-0.5 text-[10px] font-bold text-white ring-2 ring-white/70">
                <Zap className="h-3 w-3 fill-current" />
                {t("priority.urgent")}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  };

  const tile = (icon: ReactNode, label: string, value: ReactNode, tone: string) => (
    <div className={`rounded-lg px-2 py-1 ${tone}`}>
      <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-[inherit] opacity-80">
        {icon}
        {label}
      </p>
      {/* A long name wraps rather than being cut short. */}
      <p className="mt-0.5 break-words text-sm font-bold leading-snug text-ink">{value}</p>
    </div>
  );

  const meta = (
    <div className="grid grid-cols-2 gap-1.5 px-4 pt-2 sm:grid-cols-4">
      {tile(<UserRound className="h-3 w-3" />, t("orders.col.customer"), customer?.name ?? "—", "bg-teal/[0.08] text-teal")}
      {tile(<Phone className="h-3 w-3" />, t("common.phone"), customer?.phone ?? "—", "bg-sky-500/[0.08] text-sky-700")}
      {tile(<CalendarDays className="h-3 w-3" />, t("memo.date"), date(order.createdAt), "bg-brass/[0.12] text-[#8a5f28]")}
      {tile(<Truck className="h-3 w-3" />, t("memo.delivery"), date(order.deliveryDate), "bg-coral/[0.09] text-coral")}
    </div>
  );

  const notes = order.notes && (
    <div className="mx-4 mt-2 rounded-lg border-l-4 border-brass bg-brass/[0.07] px-3 py-1.5 text-sm">
      <span className="font-semibold text-[#8a5f28]">{t("common.notes")}:</span> {order.notes}
    </div>
  );

  // On both copies, since they are cut apart.
  const madeWith = (
    <p className="py-1 text-center text-[10px] text-ink/60">
      {t("memo.madeWith")} · <span className="font-semibold text-teal">{DORJEE_URL}</span>
    </p>
  );

  const cutLine = (
    <div className="relative my-2 flex items-center gap-2 text-[9px] uppercase tracking-widest text-ink/35">
      <Scissors className="h-3.5 w-3.5 -rotate-90" />
      <span className="flex-1 border-t-2 border-dashed border-ink/25" />
      <span>{t("memo.cutHere")}</span>
      <span className="w-6 border-t-2 border-dashed border-ink/25" />
    </div>
  );

  const printChoice = (key: string, label: string, on: boolean, toggle: () => void) => (
    <button
      key={key}
      type="button"
      role="checkbox"
      aria-checked={on}
      onClick={toggle}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
        on ? "border-teal bg-teal/[0.08] text-teal" : "border-ink/15 bg-white text-ink/55 hover:border-ink/25 hover:text-ink"
      }`}
    >
      <span className={`flex h-4 w-4 items-center justify-center rounded border ${on ? "border-teal bg-teal text-white" : "border-ink/25 bg-white"}`}>
        {on && <Check className="h-3 w-3" strokeWidth={3} />}
      </span>
      {label}
    </button>
  );

  const toolbar = (
    <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2 px-4">
      <Link href={`/orders/${order._id}`} className={btnSecondary}>
        <ArrowLeft className="h-4 w-4" />
        {t("common.back")}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={t("memo.paper")} className="flex rounded-xl border border-ink/15 bg-white p-1">
          {PAPERS.map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={paper === option}
              onClick={() => choosePaper(option)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                paper === option ? "bg-teal text-white" : "text-ink/60 hover:text-ink"
              }`}
            >
              {isSheet(option) ? option.toUpperCase() : t("memo.receipt", { size: option.replace("mm", "") })}
            </button>
          ))}
        </div>
        {isSheet(paper) && (
          <div role="radiogroup" aria-label={t("memo.colorMode")} className="flex rounded-xl border border-ink/15 bg-white p-1">
            {[false, true].map((option) => (
              <button
                key={String(option)}
                type="button"
                role="radio"
                aria-checked={inkSaver === option}
                onClick={() => chooseInk(option)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  inkSaver === option ? "bg-teal text-white" : "text-ink/60 hover:text-ink"
                }`}
              >
                {t(option ? "memo.inkSaver" : "memo.color")}
              </button>
            ))}
          </div>
        )}
        <button type="button" className={btnPrimary} disabled={nothingToPrint} onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          {t("common.print")}
        </button>
      </div>

      {items.length > 1 && (
        <div className="w-full rounded-xl border border-ink/10 bg-white p-3">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs">
            <p className="font-semibold text-ink">{t("memo.choose")}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="font-semibold text-teal hover:underline"
                onClick={() => {
                  setSkipCustomerCopy(false);
                  setSkippedItems([]);
                }}
              >
                {t("reorder.selectAll")}
              </button>
              <span className="text-ink/25">·</span>
              <button
                type="button"
                className="font-semibold text-ink/55 hover:text-coral"
                onClick={() => {
                  setSkipCustomerCopy(true);
                  setSkippedItems(items.map((_, index) => index));
                }}
              >
                {t("reorder.clear")}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {canSeeAmounts &&
              printChoice("customer", t("memo.customerCopy"), showCustomerCopy, () => setSkipCustomerCopy(!skipCustomerCopy))}
            {items.map((item, index) => {
              const skipped = skippedItems.includes(index);
              return printChoice(
                String(index),
                `${num(index + 1)}. ${[item.clothType, item.color].filter(Boolean).join(" · ")}`,
                !skipped,
                () => setSkippedItems(skipped ? skippedItems.filter((i) => i !== index) : [...skippedItems, index]),
              );
            })}
          </div>
          {canSeeAmounts && <p className="mt-2 text-[11px] text-ink/50">{t("memo.chooseHint")}</p>}
        </div>
      )}
    </div>
  );

  if (!isSheet(paper)) {
    return (
      <div className="min-h-screen bg-ink/[0.04] py-6 print:min-h-0 print:bg-white print:py-0">
        {/* The roll's width, and a page exactly as long as the receipt. */}
        <style>{`@media print { @page { size: ${paper} ${receiptMm}mm; margin: 0; } }`}</style>
        {toolbar}
        <p className="no-print mx-auto mb-3 max-w-md px-4 text-center text-xs text-ink/50">{t("memo.receiptHint")}</p>
        <div className="flex justify-center print:block">
          <div
            ref={receiptRef}
            className="bg-white shadow-sm ring-1 ring-ink/10 print:shadow-none print:ring-0"
            style={{ width: paper, padding: "4mm" }}
          >
            <ReceiptMemo order={order} customer={customer} shop={shop} width={paper} slips={slips.map(({ item }) => item)} showCustomerCopy={showCustomerCopy} trackLink={trackLink} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink/[0.04] py-6 print:min-h-0 print:bg-white print:py-0">
      {/* The sheet; globals.css defaults to A4. */}
      <style>{`@media print { @page { size: ${paper.toUpperCase()}; margin: ${SHEETS[paper].margin}mm; } }`}</style>
      {toolbar}
      {paper === "a5" && <p className="no-print mx-auto mb-3 max-w-md px-4 text-center text-xs text-ink/50">{t("memo.a5Hint")}</p>}

      {/* On screen as wide as the sheet lays it out, so its height here is its printed height. */}
      <div className="mx-auto w-full max-w-[var(--sheet-layout)] print:max-w-none" style={{ "--sheet-layout": `${SHEETS[paper].layout}mm` } as CSSProperties}>
        <div
          ref={memoRef}
          className={`memo text-ink ${lang === "bn" ? "memo-bn" : ""} ${inkSaver ? "memo-ink" : ""}`}
          style={{ "--memo-zoom": memoZoom } as CSSProperties}
        >
        {/* Customer copy (has prices, so only for users who can see money) */}
        {showCustomerCopy && (
          <>
            <section className="memo-keep overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-ink/10 print:shadow-none">
              {header(t("memo.customerCopy"), "solid")}
              <div className="h-1 bg-gradient-to-r from-brass via-coral to-teal" />
              {meta}

              <div className="px-4 pt-2">
                <table className="w-full overflow-hidden rounded-lg text-sm">
                  <thead>
                    <tr className="bg-teal text-left text-[10px] uppercase tracking-wider text-white">
                      <th className="rounded-l-lg py-1 pl-2 font-semibold">{t("memo.item")}</th>
                      <th className="py-1 text-right font-semibold">{t("orderForm.qty")}</th>
                      <th className="py-1 text-right font-semibold">{t("memo.rate")}</th>
                      <th className="rounded-r-lg py-1 pr-2 text-right font-semibold">{t("memo.total")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item, index) => (
                      <tr key={index} className={index % 2 ? "bg-paper" : "bg-white"}>
                        <td className="py-1 pl-2 align-top">
                          <div className="flex items-start gap-2">
                            <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-teal/10 text-[9px] font-bold text-teal">
                              {num(index + 1)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[15px] font-bold text-ink">{item.clothType}</p>
                              <PriceBreakdown item={item} />
                              <ItemFabricDetails item={item} variant="print" />
                            </div>
                          </div>
                        </td>
                        <td className="py-1 text-right align-top font-semibold">{num(item.quantity)}</td>
                        <td className="py-1 text-right align-top font-medium text-ink/80">{money(item.price)}</td>
                        <td className="py-1 pr-2 text-right align-top font-bold">{money(item.price * item.quantity)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-end justify-between gap-3 px-4 pt-2">
                <div className="flex flex-1 flex-col items-start justify-between gap-3 self-stretch">
                  {order.notes && (
                    <div className="w-full rounded-lg border-l-4 border-brass bg-brass/[0.07] px-3 py-1.5 text-xs">
                      <span className="font-semibold text-[#8a5f28]">{t("common.notes")}:</span> {order.notes}
                    </div>
                  )}
                  <div className="flex w-full items-end justify-between gap-3">
                    {trackLink && (
                      <div className="flex items-center gap-2.5 rounded-xl bg-teal/[0.06] p-2 pr-3 ring-1 ring-teal/15">
                        <OrderQr url={trackLink} size="18mm" className="rounded-md bg-white p-1" />
                        <div className="max-w-[46mm]">
                          <p className="text-xs font-bold text-teal">{t("memo.scan")}</p>
                          <p className="mt-0.5 text-[10px] leading-snug text-ink/55">{t("memo.scanSub")}</p>
                        </div>
                      </div>
                    )}
                    {paidInFull && (
                      <div
                        className={`inline-block -rotate-[8deg] rounded-xl border-[3px] border-emerald-600 px-5 py-1.5 text-2xl font-black text-emerald-600 opacity-80 ${
                          // Letter-spacing breaks Bangla letters apart, so the stamp is spaced in English only.
                          lang === "en" ? "uppercase tracking-[0.2em]" : ""
                        }`}
                      >
                        {t("memo.paid")}
                      </div>
                    )}
                  </div>
                </div>
                <dl className="w-64 space-y-0.5 rounded-xl bg-paper px-3 py-2 text-xs ring-1 ring-brass/20">
                  {split.fabric > 0 && (
                    <>
                      <div className="flex justify-between text-ink/55">
                        <dt>{t("price.totalMaking")}</dt>
                        <dd>{money(split.making)}</dd>
                      </div>
                      <div className="flex justify-between border-b border-dashed border-brass/30 pb-1 text-ink/55">
                        <dt>{t("price.totalFabric")}</dt>
                        <dd>{money(split.fabric)}</dd>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-ink/65">{t("orderForm.subtotal")}</dt>
                    <dd className="font-medium">{money(order.amount)}</dd>
                  </div>
                  {(order.discount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>{t("orderForm.discount").replace(" (৳)", "")}</dt>
                      <dd className="font-medium">−{money(order.discount ?? 0)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between font-semibold">
                    <dt>{t("orderForm.payable")}</dt>
                    <dd>{money(payable(order))}</dd>
                  </div>
                  <div className="flex justify-between text-teal">
                    <dt>{t("orders.paid")}</dt>
                    <dd className="font-semibold">{money(order.paidAmount ?? 0)}</dd>
                  </div>
                  <div
                    className={`-mx-1 mt-1 flex items-center justify-between rounded-lg px-3 py-1.5 text-sm font-bold text-white ${
                      due > 0 ? "bg-coral" : "bg-emerald-600"
                    }`}
                  >
                    <dt>{t("orderForm.due")}</dt>
                    <dd>{money(due)}</dd>
                  </div>
                </dl>
              </div>

              <div className="mt-2 flex items-end justify-between gap-4 border-t border-dashed border-ink/15 bg-ink/[0.02] px-4 py-1.5 text-[11px] text-ink/60">
                <div>
                  <p className="flex items-center gap-1.5 text-ink/60">
                    <Scissors className="h-3.5 w-3.5 text-teal" />
                    {t("memo.thanks")}
                  </p>
                  <p className="mt-0.5 text-[10px] text-ink/60">
                    {t("memo.madeWith")} · <span className="font-semibold text-teal">{DORJEE_URL}</span>
                  </p>
                </div>
                {facebook && (
                  <div className="flex items-center gap-2">
                    {facebook.qr && <OrderQr url={facebook.url} size="14mm" className="rounded bg-white p-0.5" />}
                    <div className="max-w-[48mm]">
                      <p className="flex items-center gap-1 font-semibold text-[#1877F2]">
                        <FacebookIcon className="h-3.5 w-3.5" />
                        {t("memo.facebook")}
                      </p>
                      <p className="break-all text-ink/70">{facebook.label}</p>
                    </div>
                  </div>
                )}
                <div className="min-w-[150px] text-center">
                  {shop.signature && <Signature path={shop.signature} className="mx-auto mb-0.5 text-ink" style={{ width: "32mm", height: "9mm" }} />}
                  <p className="border-t border-ink/40 pt-1 text-ink/60">{t("memo.signature")}</p>
                </div>
              </div>
            </section>

            {slips.length > 0 && cutLine}
          </>
        )}

        {/* Workshop copy: one cuttable slip per item, measurements only */}
        {slips.length > 0 && (
        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-ink/10 print:shadow-none">
          <div className="px-3 pt-2">
            {slips.map(({ item, index }, position) => {
              const accent = ACCENTS[index % ACCENTS.length];
              const measurements = Object.entries(item.measurements ?? {});
              return (
                <div key={index}>
                  {position > 0 && cutLine}
                  <div className={`memo-slip overflow-hidden rounded-lg ring-1 ${accent.ring}`}>
                    {/* One header row: what to make, for which order and customer, by when. */}
                    {/* One size and font for the whole line; weight and colour tell the parts apart.
                        No part is broken or cut short: when the line is full, whole parts move down. */}
                    <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 whitespace-nowrap px-2 py-1 text-sm leading-snug ${accent.soft}`}>
                      <span className="font-bold text-ink">{formatOrderNo(order)}</span>
                      {order.priority === "urgent" && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-coral px-1.5 py-px font-bold text-white">
                          <Zap className="h-2.5 w-2.5 fill-current" />
                          {t("priority.urgent")}
                        </span>
                      )}
                      <span className={`flex items-center gap-1 font-bold ${accent.text}`}>
                        <Ruler className="h-4 w-4" />
                        {item.clothType}
                      </span>
                      {item.quantity > 1 && (
                        <span className={`rounded-full px-1.5 py-px font-bold text-white ${accent.bar}`}>× {num(item.quantity)}</span>
                      )}
                      {/* Cut short only if longer than the whole line. */}
                      <span className="min-w-0 max-w-full truncate font-medium text-ink/80">
                        {customer?.name ?? "—"} · {customer?.phone ?? "—"}
                      </span>
                      <span className="ml-auto shrink-0 text-ink/80">
                        <span className={`mr-1.5 font-bold ${accent.text}`}>{t("memo.tailorCopy")}</span>
                        {t("memo.delivery")}: <span className="font-semibold text-ink">{date(order.deliveryDate)}</span>
                      </span>
                    </div>
                    <div className="flex px-2 pb-1.5 pt-1">
                      <div className={`w-1 shrink-0 ${accent.bar}`} />
                      {/* The shared fabric details read a size up on the workshop copy. */}
                      <div className="min-w-0 flex-1 pl-2 [&_.text-xs]:text-sm">
                        <ItemFabricDetails item={item} variant="print" />
                        {item.measurementType && (
                          <div className="mt-1">
                            <MeasurementTypeTag item={item} variant="print" />
                          </div>
                        )}
                        {measurements.length > 0 && (
                          // Each box is as wide as its name and value (at least 17 mm), so nothing is cut
                          // short or split; boxes that don't fit move to the next row.
                          <div className="mt-1 flex flex-wrap gap-1">
                            {measurements.map(([label, value]) => (
                              <div key={label} className={`min-w-[17mm] rounded px-1.5 py-1 text-center ${accent.soft}`}>
                                <p className="text-xs font-semibold text-ink/70">{label}</p>
                                <p className="whitespace-nowrap text-xl font-bold leading-tight text-ink">
                                  <MeasurementValue value={value} />
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {notes}

          {madeWith}
        </section>
        )}
        </div>
      </div>
    </div>
  );
}
