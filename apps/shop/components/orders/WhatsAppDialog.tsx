"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, MessageCircle, MessageSquareText } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { formatters, Lang, TranslationKey, useI18n } from "../../lib/i18n";
import { fillTemplate, loadShopMessagingInfo, MessageKind, messageWording, orderMessageValues, ShopMessagingInfo, smsLink } from "../../lib/messages";
import { Customer, dueAmount, Order } from "../../lib/orders";
import { usePermissions } from "../../lib/permissions";
import { useSession } from "../../lib/session";
import { whatsappLink } from "../../lib/whatsapp";
import { useToast } from "../Toast";
import { Alert, btnSecondary, inputClass, Modal } from "../ui";

type Template = MessageKind;

const MESSAGE_LANG_KEY = "dorjee_message_lang";

/** The message language this device last picked, if any. */
function savedLang(): Lang | null {
  try {
    const stored = window.localStorage.getItem(MESSAGE_LANG_KEY);
    return stored === "en" || stored === "bn" ? stored : null;
  } catch {
    return null;
  }
}

/** The template that fits where the order is. */
function suggested(order: Order): Template {
  if (order.status === "ready") return "ready";
  if (order.status === "delivered") return "delivered";
  return "received";
}

/** A brand-coloured WhatsApp glyph, so the button is recognisable at a glance. */
export function WhatsAppIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.98L2 22l5.17-1.5A9.9 9.9 0 1 0 12.04 2Zm0 18.03a8.1 8.1 0 0 1-4.14-1.13l-.3-.18-3.07.89.9-2.99-.2-.31a8.13 8.13 0 1 1 6.81 3.72Zm4.46-6.08c-.24-.12-1.45-.72-1.68-.8-.22-.08-.39-.12-.55.12-.16.25-.63.8-.77.96-.14.17-.28.19-.53.07a6.64 6.64 0 0 1-1.95-1.21 7.33 7.33 0 0 1-1.36-1.69c-.14-.25-.01-.38.11-.5.11-.11.24-.29.37-.43.12-.15.16-.25.24-.41.08-.17.04-.31-.02-.44-.06-.12-.55-1.33-.76-1.82-.2-.48-.4-.41-.55-.42h-.47a.9.9 0 0 0-.65.31 2.75 2.75 0 0 0-.86 2.04 4.77 4.77 0 0 0 1 2.53 10.9 10.9 0 0 0 4.17 3.69c.58.25 1.04.4 1.4.51.58.19 1.12.16 1.54.1.47-.07 1.45-.6 1.66-1.17.2-.57.2-1.06.14-1.17-.06-.1-.22-.16-.47-.28Z" />
    </svg>
  );
}

/** The icon of the shop's message button: WhatsApp's, or a speech bubble for SMS. */
export function MessageIcon({ channel, className = "h-4 w-4" }: { channel: "whatsapp" | "sms"; className?: string }) {
  return channel === "whatsapp" ? <WhatsAppIcon className={className} /> : <MessageSquareText className={className} />;
}

/**
 * Opens WhatsApp with a ready-made message to the order's customer. The text
 * can be Bangla or English whatever the app language, and stays editable; amounts only appear for staff
 * who may see payments.
 */
export function WhatsAppDialog({
  open,
  onClose,
  order,
  customer,
}: {
  open: boolean;
  onClose: () => void;
  order: Order;
  customer: Pick<Customer, "name" | "phone"> | null | undefined;
}) {
  const { t, lang: appLang } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const { can, on } = usePermissions();
  const canSeeAmounts = can("payments");
  const [shop, setShop] = useState<ShopMessagingInfo | null>(null);
  const [link, setLink] = useState("");
  const [template, setTemplate] = useState<Template>(() => suggested(order));
  const [text, setText] = useState("");
  const [pickedLang, setPickedLang] = useState<Lang | null>(savedLang);

  useEffect(() => {
    if (!open) return;
    void loadShopMessagingInfo(shopId, token).then(setShop);
    setTemplate(suggested(order));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, order._id]);

  const due = dueAmount(order);
  const templates = useMemo<Template[]>(
    () => ["received", "ready", "delivered", ...(canSeeAmounts && due > 0 ? (["due"] as const) : [])],
    [canSeeAmounts, due],
  );

  const { lang, text: wording } = messageWording(template, shop?.messageTemplates?.[template], pickedLang, appLang);

  function pickLang(next: Lang) {
    setPickedLang(next);
    try {
      window.localStorage.setItem(MESSAGE_LANG_KEY, next);
    } catch {
      // Storage unavailable; the choice lasts while the dialog is open.
    }
  }

  // A tracking link is only fetched when the wording asks for one.
  useEffect(() => {
    if (!open || link || !canSeeAmounts || !wording.includes("{link}")) return;
    apiRequest<{ token: string }>(`/shops/${shopId}/orders/${order._id}/track-link`, { method: "POST" }, token)
      .then((r) => setLink(`${window.location.origin}/t/${r.token}`))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, wording]);

  // Rebuild the message whenever the template (or the data it uses) changes.
  useEffect(() => {
    if (!open) return;
    setText(fillTemplate(wording, orderMessageValues(order, customer?.name ?? "", shop, formatters(lang), { canSeeAmounts, link })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, wording, lang, shop, link, order, customer?.name]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast(t("wa.copied"));
    } catch {
      // Clipboard blocked; the text is on screen to copy by hand.
    }
  }

  const phone = customer?.phone?.trim();

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("wa.title")}
      icon={MessageCircle}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={() => void copy()} disabled={!text}>
            <Copy className="h-4 w-4" />
            {t("wa.copy")}
          </button>
          {phone && on("sms") ? (
            <a
              href={smsLink(phone, text)}
              onClick={onClose}
              className={btnSecondary}
            >
              <MessageSquareText className="h-4 w-4" />
              {t("wa.sms")}
            </a>
          ) : null}
          {phone && on("whatsapp") ? (
            <a
              href={whatsappLink(phone, text)}
              target="_blank"
              rel="noreferrer"
              onClick={onClose}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#1ebe5b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25D366]/40 focus-visible:ring-offset-2"
            >
              <WhatsAppIcon />
              {t("wa.open")}
            </a>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {phone ? (
            <p className="text-sm font-medium text-ink/70">{t("wa.to", { name: customer?.name ?? "—", phone })}</p>
          ) : (
            <Alert>{t("wa.noPhone")}</Alert>
          )}
          <div className="flex rounded-full border border-ink/15 bg-white p-0.5" role="radiogroup" aria-label={t("wa.lang")}>
            {(["bn", "en"] as const).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={lang === key}
                onClick={() => pickLang(key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${lang === key ? "bg-teal text-white" : "text-ink/60 hover:text-ink"}`}
              >
                {key === "bn" ? "বাংলা" : "English"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("wa.title")}>
          {templates.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={template === key}
              onClick={() => setTemplate(key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                template === key ? "bg-[#25D366] text-white" : "border border-ink/15 bg-white text-ink/65 hover:text-ink"
              }`}
            >
              {t(`wa.t.${key}` as TranslationKey)}
            </button>
          ))}
        </div>
        <textarea
          className={`${inputClass} min-h-[230px] leading-relaxed`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={t("wa.title")}
        />
        <p className="text-xs text-ink/50">{t("wa.hint")}</p>
      </div>
    </Modal>
  );
}
