"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle, RotateCcw, Save } from "lucide-react";
import { apiRequest } from "../lib/api";
import { TranslationKey, useI18n } from "../lib/i18n";
import { clearShopMessagingInfo, fillTemplate, MESSAGE_KINDS, MESSAGE_VARIABLES, MessageKind, MessageTemplates, MessageVariable } from "../lib/messages";
import { errorMessage, useSession } from "../lib/session";
import { useToast } from "./Toast";
import { btnPrimary, btnSecondary, cardClass, inputClass, Skeleton } from "./ui";

/**
 * Lets the owner reword each customer message (order received, ready, delivered,
 * payment reminder). Empty or unchanged wording keeps following the app's default.
 */
export function MessageTemplatesCard({ canEdit }: { canEdit: boolean }) {
  const { t, money, date } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const [kind, setKind] = useState<MessageKind>("received");
  const [texts, setTexts] = useState<Record<MessageKind, string> | null>(null);
  const [saved, setSaved] = useState<Record<MessageKind, string> | null>(null);
  const [shop, setShop] = useState({ name: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const fallback = (k: MessageKind) => t(`wa.msg.${k}` as TranslationKey);

  useEffect(() => {
    void apiRequest<{ name: string; phone: string; ownerPhone?: string; messageTemplates?: MessageTemplates }>(`/shops/${shopId}`, {}, token)
      .then((result) => {
        const loaded = Object.fromEntries(MESSAGE_KINDS.map((k) => [k, result.messageTemplates?.[k] || fallback(k)])) as Record<MessageKind, string>;
        setTexts(loaded);
        setSaved(loaded);
        setShop({ name: result.name, phone: result.phone || result.ownerPhone || "" });
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const text = texts?.[kind] ?? "";
  const setText = (value: string) => setTexts((prev) => (prev ? { ...prev, [kind]: value } : prev));

  /** Puts a {word} where the cursor is. */
  function insert(variable: MessageVariable) {
    const el = box.current;
    const word = `{${variable}}`;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + word + text.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + word.length, start + word.length);
    });
  }

  async function save() {
    if (!texts) return;
    setSaving(true);
    try {
      // Wording that matches the default is saved as empty, so it follows future default updates.
      const messageTemplates = Object.fromEntries(MESSAGE_KINDS.map((k) => [k, texts[k].trim() === fallback(k).trim() ? "" : texts[k]]));
      await apiRequest(`/shops/${shopId}`, { method: "PATCH", body: JSON.stringify({ messageTemplates }) }, token);
      clearShopMessagingInfo();
      setSaved(texts);
      toast(t("msgset.saved"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSaving(false);
    }
  }

  const sample: Partial<Record<MessageVariable, string>> = {
    name: "Sadia Rahman",
    shop: shop.name,
    no: "#0012",
    items: "Panjabi, Pajama",
    total: money(3200),
    advance: money(1000),
    paid: money(3200),
    due: money(kind === "delivered" ? 0 : 2200),
    date: date(new Date(Date.now() + 5 * 86_400_000)),
    hotline: shop.phone,
    link: `${typeof window === "undefined" ? "" : window.location.origin}/t/…`,
  };
  const dirty = JSON.stringify(texts) !== JSON.stringify(saved);
  const isDefault = text.trim() === fallback(kind).trim();

  return (
    <div className={`${cardClass} space-y-5 p-5 sm:p-6`}>
      <div className="flex items-start gap-2.5 border-b border-ink/10 pb-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#25D366]/15 text-[#128C7E]">
          <MessageCircle className="h-4 w-4" />
        </div>
        <div>
          <p className="font-semibold text-ink">{t("msgset.title")}</p>
          <p className="mt-0.5 text-xs text-ink/55">{t("msgset.sub")}</p>
        </div>
      </div>

      {!texts ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {MESSAGE_KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                onClick={() => setKind(k)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  kind === k ? "bg-teal text-white" : "border border-ink/15 bg-white text-ink/65 hover:text-ink"
                }`}
              >
                {t(`wa.t.${k}` as TranslationKey)}
                {texts[k].trim() !== fallback(k).trim() && <span className="ml-1 opacity-70">•</span>}
              </button>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink/60">{isDefault ? t("msgset.default") : t("msgset.custom")}</span>
                {canEdit && !isDefault && (
                  <button type="button" onClick={() => setText(fallback(kind))} className="inline-flex items-center gap-1 text-xs font-medium text-teal hover:underline">
                    <RotateCcw className="h-3 w-3" />
                    {t("msgset.reset")}
                  </button>
                )}
              </div>
              <textarea
                ref={box}
                className={`${inputClass} min-h-[220px] leading-relaxed`}
                value={text}
                onChange={(e) => setText(e.target.value)}
                readOnly={!canEdit}
                maxLength={1500}
                aria-label={t(`wa.t.${kind}` as TranslationKey)}
              />
              {canEdit && (
                <div className="flex flex-wrap gap-1.5">
                  {MESSAGE_VARIABLES.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insert(v)}
                      className="rounded-lg border border-teal/25 bg-teal/[0.05] px-2 py-1 text-[11px] font-medium text-teal hover:bg-teal/10"
                      title={`{${v}}`}
                    >
                      + {t(`msgset.v.${v}` as TranslationKey)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-ink/60">{t("msgset.preview")}</span>
              <div className="rounded-2xl bg-[#e7ddd3] p-3">
                <p className="ml-auto max-w-[95%] whitespace-pre-wrap rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3 py-2 text-sm leading-relaxed text-ink shadow-sm">
                  {fillTemplate(text, sample) || "—"}
                </p>
              </div>
            </div>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink/10 pt-4">
              {dirty && <span className="text-sm font-medium text-amber-700">{t("catalog.unsaved")}</span>}
              {dirty && (
                <button type="button" className={btnSecondary} onClick={() => setTexts(saved)}>
                  {t("common.cancel")}
                </button>
              )}
              <button type="button" className={btnPrimary} onClick={() => void save()} disabled={!dirty || saving}>
                <Save className="h-4 w-4" />
                {t("common.saveChanges")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
