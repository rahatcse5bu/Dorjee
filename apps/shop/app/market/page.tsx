"use client";

import Link from "next/link";
import { ReactNode, useEffect, useState } from "react";
import { Check, LucideIcon, MessageSquare, PackageCheck, ScanText, Users } from "lucide-react";
import { BkashPayment, FALLBACK_INFO, PaymentInfo, takeBkashOutcome } from "../../components/BkashPayment";
import { useToast } from "../../components/Toast";
import { Alert, cardClass, PageHeader, Skeleton } from "../../components/ui";
import { apiRequest } from "../../lib/api";
import { useI18n } from "../../lib/i18n";
import { CustomerUsage } from "../../lib/limits";
import { usePermissions } from "../../lib/permissions";
import { errorMessage, useSession } from "../../lib/session";

interface Pack {
  qty: number;
  priceBdt: number;
  regularBdt: number;
  chargeBdt: number;
  payableBdt: number;
}

interface Market {
  packs: Pack[];
  usage: CustomerUsage;
  /** False during the free trial. */
  canBuy: boolean;
}

function AddonCard({ icon: Icon, title, body, badge, children }: { icon: LucideIcon; title: string; body: string; badge?: string; children?: ReactNode }) {
  return (
    <div className={`${cardClass} p-5 sm:p-6`}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-ink">{title}</h2>
            {badge && <span className="rounded-full bg-brass/15 px-2 py-0.5 text-[11px] font-semibold text-brass">{badge}</span>}
          </div>
          <p className="mt-0.5 text-sm text-ink/60">{body}</p>
        </div>
      </div>
      {children && <div className="mt-4 space-y-4">{children}</div>}
    </div>
  );
}

export default function MarketPage() {
  const { t, money, num } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const canPay = usePermissions().can("subscription", "manage");
  const [market, setMarket] = useState<Market | null>(null);
  const [info, setInfo] = useState<PaymentInfo>(FALLBACK_INFO);
  const [pending, setPending] = useState(0);
  const [qty, setQty] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function loadData() {
    const [marketResult, payments, infoResult] = await Promise.all([
      apiRequest<Market>(`/shops/${shopId}/market`, {}, token),
      apiRequest<Array<{ status: string; extraCustomers?: number }>>(`/shops/${shopId}/payments`, {}, token),
      apiRequest<PaymentInfo>(`/subscription-plans/payment-info`, {}, token).catch(() => FALLBACK_INFO),
    ]);
    setMarket(marketResult);
    setPending(payments.filter((p) => p.extraCustomers && p.status === "pending").length);
    setInfo(infoResult);
  }

  useEffect(() => {
    // Back from bKash checkout: the API has already verified the payment and installed the add-on.
    const outcome = takeBkashOutcome();
    if (outcome === "success") toast(t("market.bought"));
    else if (outcome) setError(outcome === "cancel" ? t("sub.bkashCancel") : t("sub.bkashFailure"));
    void loadData().catch((err) => setError(errorMessage(err, t("common.somethingWrong"))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const customers = market?.usage.customers;
  const extra = market?.usage.extraCustomers ?? 0;
  const selected = market?.packs.find((p) => p.qty === qty);

  // Why the packs can't be bought, if they can't.
  const blocked = !market
    ? null
    : customers!.limit === 0
      ? t("market.unlimited")
      : market.packs.length === 0
        ? t("market.notOnSale")
        : !market.canBuy
          ? t("market.trial")
          : !canPay
            ? t("market.noPermission")
            : null;

  return (
    <section className="space-y-5">
      <PageHeader title={t("nav.market")} subtitle={t("market.sub")} />
      {error && <Alert>{error}</Alert>}

      {!market && !error && <Skeleton className="h-40 w-full" />}
      {market && (
        <div className={`${cardClass} flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4`}>
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <PackageCheck className="h-4 w-4 text-teal" />
            {t("market.myAddons")}
          </p>
          <p className={`text-sm ${extra ? "font-semibold text-emerald-700" : "text-ink/60"}`}>
            {extra ? t("market.extra", { n: num(extra) }) : t("market.none")}
          </p>
          {customers!.limit > 0 && (
            <p className="text-sm text-ink/60">{t("market.limitNow", { used: num(customers!.used), limit: num(customers!.limit) })}</p>
          )}
          {pending > 0 && (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{t("market.pending", { n: num(pending) })}</span>
          )}
        </div>
      )}

      {market && (
        <AddonCard icon={Users} title={t("market.customers")} body={t("market.customersBody")}>
          {market.packs.length > 0 && customers!.limit > 0 && (
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" role="radiogroup" aria-label={t("market.customers")}>
              {market.packs.map((pack) => {
                const on = pack.qty === qty;
                return (
                  <button
                    key={pack.qty}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!!blocked}
                    onClick={() => setQty(pack.qty)}
                    className={`rounded-xl border-2 p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      on ? "border-teal bg-teal/[0.06]" : "border-ink/10 bg-white enabled:hover:border-teal/40"
                    }`}
                  >
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold text-ink">
                      {t("market.extra", { n: num(pack.qty) })}
                      {on && <Check className="h-4 w-4 text-teal" />}
                    </span>
                    <span className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
                      <span className="text-xl font-bold text-ink">{money(pack.priceBdt)}</span>
                      {pack.regularBdt > pack.priceBdt && (
                        <span className="text-sm text-ink/40 line-through">
                          <span className="sr-only">{t("sub.regular")}: </span>
                          {money(pack.regularBdt)}
                        </span>
                      )}
                    </span>
                    {pack.regularBdt > pack.priceBdt && (
                      <span className="mt-2 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {t("sub.save", { amount: money(pack.regularBdt - pack.priceBdt) })}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
          {blocked && (
            <Alert kind="info">
              {blocked}
              {!market.canBuy && market.packs.length > 0 && customers!.limit > 0 && (
                <Link href="/subscription" className="ml-1.5 font-semibold underline">
                  {t("limits.viewPlans")}
                </Link>
              )}
            </Alert>
          )}
          {selected && !blocked && (
            <>
              <p className="text-sm font-semibold text-ink">{t("market.payFor", { item: t("market.extra", { n: num(selected.qty) }) })}</p>
              <BkashPayment
                purchase={{ extraCustomers: selected.qty }}
                label={t("market.extra", { n: num(selected.qty) })}
                listPrice={selected.priceBdt}
                price={selected.priceBdt}
                due={{ charge: selected.chargeBdt, total: selected.payableBdt }}
                info={info}
                onlineBody={t("market.onlineBody")}
                onSubmitted={async () => {
                  setQty(null);
                  await loadData();
                }}
              />
            </>
          )}
        </AddonCard>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <AddonCard icon={ScanText} title={t("market.scans")} body={t("market.scansBody")} badge={t("market.soon")} />
        <AddonCard icon={MessageSquare} title={t("market.messages")} body={t("market.messagesBody")} badge={t("market.soon")} />
      </div>
    </section>
  );
}
