"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CalendarDays, Check, Languages, MapPin, Phone, Scissors, Wallet, XCircle } from "lucide-react";
import { Skeleton } from "../../../components/ui";
import { apiRequest } from "../../../lib/api";
import { TranslationKey, useI18n } from "../../../lib/i18n";

interface TrackedOrder {
  shop: { name: string; phone: string; ownerPhone: string | null; address: string | null } | null;
  orderNo: number | null;
  customerName: string | null;
  status: string;
  priority?: "normal" | "urgent";
  statusHistory: Array<{ status: string; at: string }>;
  items: Array<{ clothType: string; quantity: number }>;
  payable: number;
  paidAmount: number;
  due: number;
  deliveryDate: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

const STEPS = ["confirmed", "in_tailoring", "ready", "delivered"] as const;
const REFRESH_MS = 60_000;

/**
 * The page a customer reaches by scanning the QR on their memo: live progress,
 * garments and bill for one order. No sign-in; the code in the link is the key.
 */
export default function TrackOrderPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const { t, lang, setLang, money, date, num } = useI18n();
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setOrder(await apiRequest<TrackedOrder>(`/track/${encodeURIComponent(token)}`));
      setFailed(false);
    } catch {
      // A failed refresh keeps showing the last loaded details.
      setFailed(true);
    }
  }, [token]);

  // Live: refreshed every minute and whenever the customer comes back to the tab.
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load]);

  const no = order?.orderNo ? `#${String(order.orderNo).padStart(4, "0")}` : "";
  const cancelled = order?.status === "cancelled";
  // A draft is waiting for the shop to confirm; it shows as the first step not yet reached.
  const reached = order ? STEPS.indexOf(order.status as (typeof STEPS)[number]) : -1;
  const reachedAt = (step: string) => order?.statusHistory.find((h) => h.status === step)?.at;

  return (
    <div className="min-h-screen pb-12">
      <header className="bg-gradient-to-br from-teal via-[#146f79] to-[#0f4250] px-4 pb-16 pt-5 text-white">
        <div className="mx-auto flex max-w-lg items-start justify-between gap-3">
          <div className="min-w-0">
            {order?.shop ? (
              <>
                <p className="text-xl font-bold leading-tight text-white">{order.shop.name}</p>
                {order.shop.address && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-white/75">
                    <MapPin className="h-3 w-3 shrink-0" />
                    {order.shop.address}
                  </p>
                )}
              </>
            ) : (
              <p className="flex items-center gap-2 text-lg font-bold text-white">
                <Scissors className="h-5 w-5" /> Dorjee
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "bn" : "en")}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
          >
            <Languages className="h-3.5 w-3.5" />
            {t("nav.language")}
          </button>
        </div>
      </header>

      <main className="mx-auto -mt-12 max-w-lg space-y-3 px-4">
        {failed && !order ? (
          <div className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-ink/10">
            <XCircle className="mx-auto h-10 w-10 text-coral" />
            <p className="mt-3 text-sm text-ink/70">{t("track.notFound")}</p>
          </div>
        ) : !order ? (
          <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-ink/10">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : (
          <>
            {/* Order and status */}
            <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-ink/10">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold text-ink">
                    {t("track.title", { no })}
                    {order.priority === "urgent" && (
                      <span className="rounded-full bg-coral px-2.5 py-0.5 text-xs font-bold text-white">{t("priority.urgent")}</span>
                    )}
                  </h1>
                  {order.customerName && <p className="mt-0.5 text-sm text-ink/60">{t("track.for", { name: order.customerName })}</p>}
                </div>
                {!cancelled && order.deliveryDate && (
                  <div className="shrink-0 rounded-xl bg-coral/[0.08] px-3 py-2 text-right">
                    <p className="flex items-center justify-end gap-1 text-[10px] font-semibold uppercase tracking-wider text-coral">
                      <CalendarDays className="h-3 w-3" />
                      {t("track.delivery")}
                    </p>
                    <p className="text-sm font-bold text-ink">{date(order.deliveryDate)}</p>
                  </div>
                )}
              </div>

              {cancelled ? (
                <p className="mt-4 rounded-xl bg-coral/10 px-4 py-3 text-sm font-semibold text-coral">{t("track.cancelled")}</p>
              ) : (
                <ol className="mt-5">
                  {[{ key: "ordered", at: order.createdAt }, ...STEPS.map((step) => ({ key: step, at: reachedAt(step) }))].map((step, i, all) => {
                    // Step 0 ("order placed") is always done; the rest follow the order's status.
                    const done = i === 0 || i - 1 <= reached;
                    const current = i - 1 === reached || (i === 0 && reached < 0);
                    return (
                      <li key={step.key} className="flex gap-3">
                        <div className="flex flex-col items-center">
                          <span
                            className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                              done ? "bg-teal text-white" : "border-2 border-ink/15 bg-white text-ink/30"
                            } ${current ? "ring-4 ring-teal/20" : ""}`}
                          >
                            {done ? <Check className="h-4 w-4" /> : num(i + 1)}
                          </span>
                          {i < all.length - 1 && <span className={`w-0.5 flex-1 ${i <= reached ? "bg-teal" : "bg-ink/10"}`} style={{ minHeight: 20 }} />}
                        </div>
                        <div className="pb-3">
                          <p className={`text-sm font-semibold ${done ? "text-ink" : "text-ink/40"}`}>
                            {step.key === "ordered" ? t("track.ordered") : t(`status.${step.key}` as TranslationKey)}
                          </p>
                          {done && step.at && <p className="text-xs text-ink/45">{date(step.at)}</p>}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {/* Garments */}
            <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-ink/10">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink/70">
                <Scissors className="h-4 w-4 text-teal" />
                {t("track.items")}
              </h2>
              <ul className="mt-2 divide-y divide-ink/[0.07]">
                {order.items.map((item, i) => (
                  <li key={i} className="flex items-center justify-between py-2 text-sm">
                    <span className="font-medium text-ink">{item.clothType}</span>
                    <span className="text-ink/55">× {num(item.quantity)}</span>
                  </li>
                ))}
              </ul>
            </section>

            {/* Bill */}
            <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-ink/10">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink/70">
                <Wallet className="h-4 w-4 text-teal" />
                {t("track.bill")}
              </h2>
              <dl className="mt-2 space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-ink/60">{t("track.total")}</dt>
                  <dd className="font-semibold text-ink">{money(order.payable)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-ink/60">{t("track.paid")}</dt>
                  <dd className="font-semibold text-teal">{money(order.paidAmount)}</dd>
                </div>
              </dl>
              {!cancelled && (
                <div
                  className={`mt-3 flex items-center justify-between rounded-xl px-4 py-3 font-bold text-white ${
                    order.due > 0 ? "bg-coral" : "bg-emerald-600"
                  }`}
                >
                  <span>{order.due > 0 ? t("track.due") : t("track.paidInFull")}</span>
                  {order.due > 0 && <span className="text-lg">{money(order.due)}</span>}
                </div>
              )}
            </section>

            {/* Contact */}
            {order.shop && (
              <div className="grid grid-cols-2 gap-2">
                <a href={`tel:${order.shop.phone}`} className="flex items-center justify-center gap-2 rounded-xl bg-white px-3 py-3 text-sm font-semibold text-teal shadow-sm ring-1 ring-ink/10">
                  <Phone className="h-4 w-4" />
                  {t("track.call")}
                </a>
                {order.shop.ownerPhone && (
                  <a href={`tel:${order.shop.ownerPhone}`} className="flex items-center justify-center gap-2 rounded-xl bg-white px-3 py-3 text-sm font-semibold text-teal shadow-sm ring-1 ring-ink/10">
                    <Phone className="h-4 w-4" />
                    {t("track.callOwner")}
                  </a>
                )}
              </div>
            )}

            {order.updatedAt && <p className="pt-1 text-center text-xs text-ink/40">{t("track.updated", { date: date(order.updatedAt) })}</p>}
          </>
        )}
      </main>
    </div>
  );
}
