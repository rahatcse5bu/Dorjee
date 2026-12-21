"use client";

import { FormEvent, useState } from "react";
import { Copy, CreditCard, Smartphone, Zap } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { errorMessage, useSession } from "../lib/session";
import { useToast } from "./Toast";
import { Alert, btnPrimary, Field, inputClass } from "./ui";

export interface PaymentInfo {
  bkashNumber: string;
  accountType: string;
  cashoutPerThousand: number;
  // Whether bKash checkout (pay online, delivered instantly) is set up on the API.
  bkashOnline?: boolean;
  // False when the admin turned manual Send Money off.
  manualPayment?: boolean;
}

export const FALLBACK_INFO: PaymentInfo = { bkashNumber: "01793278360", accountType: "personal", cashoutPerThousand: 18.75 };

/** The outcome bKash checkout sent the user back with, removed from the address so a reload doesn't repeat it. */
export function takeBkashOutcome() {
  const params = new URLSearchParams(window.location.search);
  const outcome = params.get("bkash");
  if (outcome) {
    params.delete("bkash");
    params.delete("trx");
    params.delete("retry");
    const rest = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
  }
  return outcome;
}

/** Pays for a plan or an add-on: bKash checkout, or Send Money with the TrxID reviewed by an admin. */
export function BkashPayment({
  purchase,
  label,
  listPrice,
  coupon,
  price,
  due,
  info,
  onlineBody,
  onSubmitted,
}: {
  /** What is bought, sent to the API as is, e.g. { planCode } or { extraCustomers }. */
  purchase: Record<string, unknown>;
  label: string;
  listPrice: number;
  coupon?: { code: string; discountBdt: number };
  /** Paid online, after any coupon. */
  price: number;
  /** Send Money: the cash-out charge and the total with it. */
  due: { charge: number; total: number };
  info: PaymentInfo;
  onlineBody: string;
  onSubmitted: () => Promise<void>;
}) {
  const { t, money, num } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const [senderNumber, setSenderNumber] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  async function payWithBkash() {
    setError("");
    setRedirecting(true);
    try {
      const { bkashURL } = await apiRequest<{ bkashURL: string }>(
        `/shops/${shopId}/payments/bkash`,
        { method: "POST", body: JSON.stringify({ ...purchase, returnOrigin: window.location.origin }) },
        token,
      );
      window.location.href = bkashURL;
    } catch (err) {
      setError(errorMessage(err, t("common.somethingWrong")));
      setRedirecting(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await apiRequest(
        `/shops/${shopId}/payments/manual`,
        { method: "POST", body: JSON.stringify({ ...purchase, method: "bkash_manual", senderNumber, transactionId }) },
        token,
      );
      setTransactionId("");
      toast(t("sub.submitted"));
      await onSubmitted();
    } catch (err) {
      setError(errorMessage(err, t("common.somethingWrong")));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(info.bkashNumber);
      toast(t("sub.copied"));
    } catch {
      // Clipboard blocked; the number is on screen to type.
    }
  }

  const manualForm = (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Where to send the money */}
      <div className="overflow-hidden rounded-2xl border border-[#e2136e]/25 bg-[#e2136e]/[0.04]">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#c0105d]">
              <Smartphone className="h-3.5 w-3.5" />
              {t("sub.sendMoneyTo")}
              <span className="rounded-full bg-[#e2136e] px-2 py-0.5 text-[10px] font-bold text-white">{t("sub.personal")}</span>
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tracking-wide text-ink">{info.bkashNumber}</p>
          </div>
          <button
            type="button"
            onClick={() => void copyNumber()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2136e]/30 bg-white px-3 py-2 text-xs font-semibold text-[#c0105d] hover:bg-[#e2136e]/5"
          >
            <Copy className="h-3.5 w-3.5" />
            {t("sub.copy")}
          </button>
        </div>
        <dl className="space-y-1.5 border-t border-[#e2136e]/15 bg-white/70 px-4 py-3 text-sm sm:px-5">
          <div className="flex justify-between gap-4">
            <dt className="text-ink/60">{label}</dt>
            <dd className="font-medium text-ink">{money(listPrice)}</dd>
          </div>
          {coupon && (
            <div className="flex justify-between gap-4 text-emerald-700">
              <dt>{t("sub.couponLine", { code: coupon.code })}</dt>
              <dd className="font-medium">− {money(coupon.discountBdt)}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-ink/60">{t("sub.cashout", { rate: num(info.cashoutPerThousand) })}</dt>
            <dd className="font-medium text-ink">+ {money(due.charge)}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-ink/10 pt-1.5">
            <dt className="font-semibold text-ink">{t("sub.totalToSend")}</dt>
            <dd className="text-lg font-bold text-[#c0105d]">{money(due.total)}</dd>
          </div>
        </dl>
        <ol className="list-decimal space-y-0.5 border-t border-[#e2136e]/15 px-4 py-3 pl-9 text-xs text-ink/65 sm:px-5 sm:pl-10">
          <li>{t("sub.step1")}</li>
          <li>{t("sub.step2", { number: info.bkashNumber, amount: money(due.total) })}</li>
          <li>{t("sub.step3")}</li>
        </ol>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("sub.senderNumber")}>
          <input
            className={inputClass}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="01XXXXXXXXX"
            value={senderNumber}
            onChange={(e) => setSenderNumber(e.target.value)}
            pattern="^(\+?88)?01[3-9][0-9]{8}$"
            title={t("sub.senderNumberHint")}
            required
          />
        </Field>
        <Field label={t("sub.txnId")}>
          <input
            className={`${inputClass} font-mono uppercase`}
            placeholder="BKA1B2C3D4"
            value={transactionId}
            onChange={(e) => setTransactionId(e.target.value)}
            required
          />
        </Field>
      </div>
      <div className="flex justify-end">
        <button type="submit" className={btnPrimary} disabled={submitting}>
          <CreditCard className="h-4 w-4" />
          {t("sub.submit")}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-4">
      {info.bkashOnline && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#e2136e]/25 bg-[#e2136e]/[0.04] p-4 sm:p-5">
          <div className="min-w-0 flex-1 basis-64">
            <p className="flex items-center gap-1.5 font-semibold text-ink">
              <Zap className="h-4 w-4 text-[#e2136e]" />
              {t("sub.payOnline")}
            </p>
            <p className="mt-0.5 text-xs text-ink/60">{onlineBody}</p>
          </div>
          <button
            type="button"
            onClick={() => void payWithBkash()}
            disabled={redirecting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#e2136e] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#c0105d] disabled:opacity-60 sm:w-auto"
          >
            <Smartphone className="h-4 w-4" />
            {redirecting ? t("sub.redirecting") : t("sub.payNow", { amount: money(price) })}
          </button>
        </div>
      )}
      {info.manualPayment === false ? null : info.bkashOnline ? (
        <details className="group rounded-2xl border border-ink/10 bg-white/60">
          <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-ink/70 hover:text-ink">
            {t("sub.orManual")}
          </summary>
          <div className="space-y-4 border-t border-ink/10 p-4">{manualForm}</div>
        </details>
      ) : (
        manualForm
      )}
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
