import type { CustomerUsage } from "./limits";

export interface PromoPlan {
  code: string;
  months: number;
  priceBdt: number;
  regularBdt?: number;
}

export interface PromoPack {
  qty: number;
  priceBdt: number;
  regularBdt: number;
}

export type Promo =
  /** On the free trial: the best-value plan. */
  | { kind: "trial"; plan: PromoPlan; regular: number; perDay: number }
  /** Paying more per month than the best-value plan costs. */
  | { kind: "save"; plan: PromoPlan; regular: number; perDay: number; monthlyNow: number; monthlyThen: number }
  /** Close to the customer limit, with packs on sale in the Market. */
  | { kind: "room"; pack: PromoPack; used: number; limit: number };

const DAY_MS = 86_400_000;
/** Days before the popup may show again; a paying shop is asked far less often. */
const QUIET_DAYS: Record<Promo["kind"], number> = { trial: 3, room: 7, save: 30 };

/** The one offer that helps this shop now, or null when there's nothing honest to sell it. */
export function pickPromo(status: string | undefined, plans: PromoPlan[], market: { packs: PromoPack[]; usage: CustomerUsage; canBuy: boolean }): Promo | null {
  const perMonth = (p: PromoPlan) => p.priceBdt / p.months;
  const best = [...plans].sort((a, b) => perMonth(a) - perMonth(b) || b.months - a.months)[0];
  const offer = best && {
    plan: best,
    regular: Math.max(best.regularBdt ?? 0, best.priceBdt),
    perDay: Math.ceil((perMonth(best) * 12) / 365),
  };

  if (status === "trial") return offer ? { kind: "trial", ...offer } : null;
  if (status !== "active") return null; // Overdue and ended shops already get their own notice.

  const { used, limit } = market.usage.customers;
  const pack = [...market.packs].sort((a, b) => a.priceBdt - b.priceBdt)[0];
  if (market.canBuy && pack && limit > 0 && used >= limit * 0.8) return { kind: "room", pack, used, limit };

  const current = plans.find((p) => p.code === market.usage.planCode);
  if (!offer || !current) return null;
  const [monthlyNow, monthlyThen] = [Math.round(perMonth(current)), Math.round(perMonth(best))];
  return monthlyThen < monthlyNow && best.months > current.months ? { kind: "save", ...offer, monthlyNow, monthlyThen } : null;
}

/** Whether enough days have passed since any popup was last shown on this device. */
export const promoDue = (kind: Promo["kind"], lastShown: number, now: number) => now - lastShown >= QUIET_DAYS[kind] * DAY_MS;
