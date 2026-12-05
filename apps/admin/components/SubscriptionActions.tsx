"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Ban, CalendarClock, CalendarPlus, History, Loader2, X } from "lucide-react";
import { apiRequest } from "../lib/api";
import { getAdminToken } from "../lib/auth";

export interface AdminChange {
  action: "extend" | "set_end" | "revoke";
  by: string;
  at: string;
  note?: string;
  fromStatus?: string;
  toStatus?: string;
  fromEndsAt?: string | null;
  toEndsAt?: string | null;
}

type Mode = "extend" | "set_end" | "revoke";

const PRESETS: Array<{ label: string; amount: number; unit: "days" | "months" }> = [
  { label: "7 days", amount: 7, unit: "days" },
  { label: "15 days", amount: 15, unit: "days" },
  { label: "1 month", amount: 1, unit: "months" },
  { label: "3 months", amount: 3, unit: "months" },
  { label: "6 months", amount: 6, unit: "months" },
  { label: "1 year", amount: 12, unit: "months" },
];

const ACTION_LABEL: Record<AdminChange["action"], string> = { extend: "Extended", set_end: "End date changed", revoke: "Revoked" };
const STATUS_LABEL: Record<string, string> = {
  trial: "Trial",
  active: "Active",
  past_due: "Past due",
  expired: "Expired",
  cancelled: "Cancelled",
  inactive: "None",
};

const fmtDate = (d?: string | Date | null) =>
  d ? new Date(d).toLocaleDateString("en-BD", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const fmtDateTime = (d?: string | null) =>
  d ? new Date(d).toLocaleString("en-BD", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
const toInputDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function addTo(from: Date, amount: number, unit: "days" | "months") {
  const d = new Date(from);
  if (unit === "months") d.setMonth(d.getMonth() + amount);
  else d.setDate(d.getDate() + amount);
  return d;
}

/**
 * Admin controls for a shop's plan: give more time, set an exact end date, or
 * revoke access now. Every change asks for a short reason and is listed below.
 */
export default function SubscriptionActions({
  shopId,
  status,
  endsAt,
  changes,
  adminNames,
  canEdit,
  onChanged,
}: {
  shopId: string;
  /** Effective status (trial, active, expired, past_due, cancelled, inactive). */
  status: string;
  /** When the current trial or paid period ends. */
  endsAt: string | null;
  changes: AdminChange[];
  adminNames: Record<string, string>;
  canEdit: boolean;
  onChanged: (message: string) => void;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [amount, setAmount] = useState(1);
  const [unit, setUnit] = useState<"days" | "months">("months");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isTrial = status === "trial" || status === "expired";
  const kindWord = isTrial ? "trial" : "paid period";
  const now = new Date();
  const base = endsAt && new Date(endsAt) > now ? new Date(endsAt) : now;
  const preview = mode === "extend" && amount > 0 ? addTo(base, amount, unit) : mode === "set_end" && date ? new Date(`${date}T23:59:59`) : null;

  function open(next: Mode) {
    setMode(next);
    setNote("");
    setError("");
    setAmount(1);
    setUnit("months");
    setDate(toInputDate(addTo(base, 1, "months")));
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const path = mode === "extend" ? "extend" : mode === "set_end" ? "set-end" : "revoke";
      const body =
        mode === "extend"
          ? { amount, unit, note: note.trim() || undefined }
          : mode === "set_end"
            ? { endsAt: new Date(`${date}T23:59:59`).toISOString(), note: note.trim() || undefined }
            : { note: note.trim() || undefined };
      await apiRequest(`/admin/shops/${shopId}/subscription/${path}`, { method: "POST", body: JSON.stringify(body) }, getAdminToken() ?? undefined);
      setMode(null);
      onChanged(mode === "revoke" ? "Access revoked. The shop is locked." : `Saved. The ${kindWord} now ends ${fmtDate(preview)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the change");
    } finally {
      setBusy(false);
    }
  }

  const recent = [...changes].reverse();

  return (
    <>
      {canEdit && (
        <div className="flex flex-wrap gap-2 border-t border-slate-100 px-5 py-3">
          <button
            type="button"
            onClick={() => open("extend")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-700"
          >
            <CalendarPlus className="h-4 w-4" /> Extend
          </button>
          <button
            type="button"
            onClick={() => open("set_end")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <CalendarClock className="h-4 w-4" /> Set end date
          </button>
          {status !== "cancelled" && status !== "inactive" && (
            <button
              type="button"
              onClick={() => open("revoke")}
              className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50"
            >
              <Ban className="h-4 w-4" /> Revoke
            </button>
          )}
        </div>
      )}

      {recent.length > 0 && (
        <div className="border-t border-slate-100 px-5 py-3">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <History className="h-3.5 w-3.5" /> Admin changes
          </p>
          <ul className="space-y-2 text-sm">
            {recent.slice(0, 6).map((c, i) => (
              <li key={i} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`font-medium ${c.action === "revoke" ? "text-red-600" : "text-slate-800"}`}>
                    {ACTION_LABEL[c.action]}
                    <span className="font-normal text-slate-500">
                      {" "}
                      · {fmtDate(c.fromEndsAt)} → {fmtDate(c.toEndsAt)}
                      {c.fromStatus !== c.toStatus && ` · ${STATUS_LABEL[c.fromStatus ?? ""] ?? c.fromStatus} → ${STATUS_LABEL[c.toStatus ?? ""] ?? c.toStatus}`}
                    </span>
                  </p>
                  {c.note && <p className="truncate text-xs text-slate-500">“{c.note}”</p>}
                </div>
                <p className="shrink-0 text-right text-xs text-slate-400">
                  {fmtDateTime(c.at)}
                  <span className="block">{adminNames[c.by] ?? "Admin"}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => !busy && setMode(null)}>
            <div role="dialog" aria-modal className="w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
                <h2 className="text-base font-bold text-slate-800">
                  {mode === "extend" ? `Extend the ${kindWord}` : mode === "set_end" ? "Set end date" : "Revoke access"}
                </h2>
                <button type="button" onClick={() => setMode(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="space-y-4 px-5 py-4 text-sm">
                <p className="text-slate-600">
                  Now: <span className="font-semibold text-slate-800">{STATUS_LABEL[status] ?? status}</span>
                  {endsAt && (
                    <>
                      {" "}
                      · {new Date(endsAt) > now ? "ends" : "ended"} <span className="font-semibold text-slate-800">{fmtDate(endsAt)}</span>
                    </>
                  )}
                </p>

                {mode === "extend" && (
                  <>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESETS.map((p) => {
                        const on = p.amount === amount && p.unit === unit;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => {
                              setAmount(p.amount);
                              setUnit(p.unit);
                            }}
                            className={`rounded-full px-3 py-1 text-xs font-semibold ${on ? "bg-sky-600 text-white" : "border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
                          >
                            +{p.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        value={amount}
                        onChange={(e) => setAmount(Math.max(0, Math.floor(Number(e.target.value))))}
                        className="w-24 rounded-lg border border-slate-200 px-3 py-2 text-slate-800"
                        aria-label="Amount"
                      />
                      <select value={unit} onChange={(e) => setUnit(e.target.value as "days" | "months")} className="rounded-lg border border-slate-200 px-3 py-2 text-slate-800" aria-label="Unit">
                        <option value="days">days</option>
                        <option value="months">months</option>
                      </select>
                    </div>
                    <p className="text-xs text-slate-500">
                      {endsAt && new Date(endsAt) > now ? "Added to the current end date." : "The period has ended, so it counts from today."}
                    </p>
                  </>
                )}

                {mode === "set_end" && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-slate-500">New end date</span>
                    <input
                      type="date"
                      value={date}
                      min={toInputDate(addTo(now, 1, "days"))}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-slate-800"
                    />
                    <span className="block text-xs text-slate-500">Earlier or later than now. The shop keeps access until the end of that day.</span>
                  </label>
                )}

                {mode === "revoke" && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <span>The shop is locked straight away and can't use the app until it pays or an admin extends it. Its data is kept. Payments are not refunded; use Refund on a payment for that.</span>
                  </div>
                )}

                {preview && mode !== "revoke" && (
                  <p className="rounded-lg bg-sky-50 px-3 py-2 text-sky-800">
                    New end: <span className="font-semibold">{fmtDate(preview)}</span>
                    {status !== "trial" && !isTrial && status !== "active" && " · the shop becomes active"}
                  </p>
                )}

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-500">Reason (shown in the change history)</span>
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={300}
                    placeholder={mode === "revoke" ? "e.g. Fraudulent payment" : "e.g. Paid cash at office / goodwill for downtime"}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-slate-800"
                  />
                </label>

                {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
                <button type="button" onClick={() => setMode(null)} disabled={busy} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={busy || (mode === "extend" && amount < 1) || (mode === "set_end" && !date)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
                    mode === "revoke" ? "bg-red-600 hover:bg-red-700" : "bg-sky-600 hover:bg-sky-700"
                  }`}
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {mode === "extend" ? "Extend" : mode === "set_end" ? "Save date" : "Revoke now"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
