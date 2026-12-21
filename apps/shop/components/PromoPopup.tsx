"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Banknote, CalendarClock, LucideIcon, Ruler, Sparkles, Users } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useI18n } from "../lib/i18n";
import type { CustomerUsage } from "../lib/limits";
import { pickPromo, Promo, promoDue, PromoPack, PromoPlan } from "../lib/promo";
import { useSession } from "../lib/session";
import { btnPrimary, btnSecondary, Modal } from "./ui";

const SHOWN_KEY = "dorjee_promo_shown_at";

function Benefit({ icon: Icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
        <Icon className="h-4 w-4" />
      </span>
      <span>
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-sm text-ink/60">{body}</span>
      </span>
    </li>
  );
}

/** Dorjee's own offer to whoever pays for the shop, told with the shop's own numbers. */
export function PromoPopup({ status, orders, customers, dues }: { status?: string; orders: number; customers: number; dues: number }) {
  const { t, money, num } = useI18n();
  const { token, shopId } = useSession();
  const [promo, setPromo] = useState<Promo | null>(null);

  useEffect(() => {
    void (async () => {
      const [plans, market] = await Promise.all([
        apiRequest<PromoPlan[]>("/subscription-plans", {}, token),
        apiRequest<{ packs: PromoPack[]; usage: CustomerUsage; canBuy: boolean }>(`/shops/${shopId}/market`, {}, token),
      ]);
      const next = pickPromo(status, plans, market);
      if (!next || !promoDue(next.kind, Number(window.localStorage.getItem(SHOWN_KEY) || 0), Date.now())) return;
      window.localStorage.setItem(SHOWN_KEY, String(Date.now()));
      setPromo(next);
    })().catch(() => undefined); // An ad that can't load is simply not shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!promo) return null;

  const close = () => setPromo(null);
  const price = promo.kind === "room" ? promo.pack.priceBdt : promo.plan.priceBdt;
  const regular = promo.kind === "room" ? promo.pack.regularBdt : promo.regular;
  const period = (months: number) =>
    months === 1 ? t("sub.oneMonth") : months === 12 ? t("sub.oneYear") : t("sub.months", { n: num(months) });
  const term = promo.kind === "room" ? t("market.extra", { n: num(promo.pack.qty) }) : period(promo.plan.months);

  const headline =
    promo.kind === "trial"
      ? t("promo.trialTitle", { orders: num(orders), customers: num(customers) })
      : promo.kind === "save"
        ? t("promo.saveTitle")
        : t("promo.roomTitle", { used: num(promo.used) });
  const body =
    promo.kind === "trial"
      ? t("promo.trialBody")
      : promo.kind === "save"
        ? t("promo.saveBody", { now: money(promo.monthlyNow), then: money(promo.monthlyThen) })
        : t("promo.roomBody", { used: num(promo.used), limit: num(promo.limit) });

  return (
    <Modal
      open
      onClose={close}
      icon={Sparkles}
      title={t("promo.tag")}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={close}>
            {t("pwa.later")}
          </button>
          <Link href={promo.kind === "room" ? "/market" : `/subscription?plan=${promo.plan.code}`} className={btnPrimary} onClick={close}>
            {t(`promo.${promo.kind}Cta`)}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <div>
          <p className="text-2xl font-bold leading-snug text-ink">{headline}</p>
          <p className="mt-2 text-sm leading-relaxed text-ink/70">{body}</p>
        </div>

        {promo.kind !== "save" && (
          <ul className="space-y-3">
            {promo.kind === "trial" ? (
              <>
                <Benefit icon={Ruler} title={t("promo.b1")} body={t("promo.b1Body")} />
                <Benefit icon={Banknote} title={dues > 0 ? t("promo.b2Due", { amount: money(dues) }) : t("promo.b2")} body={t("promo.b2Body")} />
                <Benefit icon={CalendarClock} title={t("promo.b3")} body={t("promo.b3Body")} />
              </>
            ) : (
              <Benefit icon={Users} title={t("promo.roomB")} body={t("promo.roomBBody")} />
            )}
          </ul>
        )}

        <div className="rounded-2xl bg-teal p-5 text-white">
          <p className="text-sm font-semibold text-white/85">{term}</p>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <span className="text-3xl font-bold">{money(price)}</span>
            {regular > price && (
              <>
                <span className="text-white/75 line-through">
                  <span className="sr-only">{t("sub.regular")}: </span>
                  {money(regular)}
                </span>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-bold text-teal">{t("sub.save", { amount: money(regular - price) })}</span>
              </>
            )}
          </p>
          <p className="mt-1.5 text-sm font-medium">{promo.kind === "room" ? t("promo.once") : t("promo.perDay", { amount: money(promo.perDay) })}</p>
        </div>
        <p className="text-xs text-ink/55">{t(`promo.${promo.kind}Note`)}</p>
      </div>
    </Modal>
  );
}
