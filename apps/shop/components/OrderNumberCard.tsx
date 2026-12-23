"use client";

import { FormEvent, useEffect, useState } from "react";
import { Hash, Save } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { clearShopMessagingInfo } from "../lib/messages";
import { errorMessage, useSession } from "../lib/session";
import { useToast } from "./Toast";
import { btnPrimary, cardClass, inputClass } from "./ui";

type Mode = "auto" | "custom";
interface Numbering {
  mode: Mode;
  next: number;
  /** The lowest the next number may be: one more than the highest in use. */
  lowest: number;
}
const MODES: Mode[] = ["auto", "custom"];

/** How new orders get their number, and the number the count goes on from. */
export function OrderNumberCard({ canEdit }: { canEdit: boolean }) {
  const { t, digits } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const [saved, setSaved] = useState<Numbering | null>(null);
  const [mode, setMode] = useState<Mode>("auto");
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);

  function show(numbering: Numbering) {
    setSaved(numbering);
    setMode(numbering.mode);
    setNext(String(numbering.next));
  }

  useEffect(() => {
    // Hidden if it can't load: saving without the real count could set it wrong.
    void apiRequest<Numbering>(`/shops/${shopId}/orders/numbering`, {}, token).then(show).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!saved) return null;
  const dirty = mode !== saved.mode || Number(next) !== saved.next;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!saved) return;
    setSaving(true);
    try {
      // Only what changed: an unchanged next number may be out of date if orders were taken meanwhile.
      const body = { ...(mode !== saved.mode && { mode }), ...(Number(next) !== saved.next && { next: Number(next) }) };
      show(await apiRequest<Numbering>(`/shops/${shopId}/orders/numbering`, { method: "PATCH", body: JSON.stringify(body) }, token));
      clearShopMessagingInfo();
      toast(t("settings.updated"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={`${cardClass} space-y-5 p-5 sm:p-6`}>
      <div className="flex items-start gap-2.5 border-b border-ink/10 pb-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
          <Hash className="h-4 w-4" />
        </div>
        <div>
          <p className="font-semibold text-ink">{t("orderNo.title")}</p>
          <p className="mt-0.5 text-xs text-ink/55">{t("orderNo.sub")}</p>
        </div>
      </div>

      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-ink/60">{t("orderNo.mode")}</span>
          <div role="radiogroup" aria-label={t("orderNo.mode")} className="flex gap-1 rounded-xl border border-ink/15 bg-white p-1">
            {MODES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={mode === option}
                onClick={() => setMode(option)}
                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  mode === option ? "bg-teal text-white" : "text-ink/60 hover:text-ink"
                }`}
              >
                {t(`orderNo.${option}`)}
              </button>
            ))}
          </div>
          <span className="block text-xs text-ink/50">{t(`orderNo.${mode}Hint`)}</span>
        </div>

        <label className="block space-y-1.5">
          <span className="block text-xs font-semibold text-ink/60">{t("orderNo.next")}</span>
          <input
            className={inputClass}
            type="number"
            inputMode="numeric"
            min={saved.lowest}
            max={999999999}
            step={1}
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
          <span className="block text-xs text-ink/50">{t("orderNo.nextHint", { no: digits(String(saved.lowest)) })}</span>
        </label>
      </fieldset>

      {canEdit && (
        <div className="flex justify-end border-t border-ink/10 pt-4">
          <button type="submit" className={btnPrimary} disabled={!dirty || saving}>
            <Save className="h-4 w-4" />
            {t("common.saveChanges")}
          </button>
        </div>
      )}
    </form>
  );
}
