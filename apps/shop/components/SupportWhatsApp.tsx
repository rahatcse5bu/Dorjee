"use client";

import { useEffect, useState } from "react";
import { API_BASE } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { whatsappLink } from "../lib/whatsapp";
import { WhatsAppIcon } from "./orders/WhatsAppDialog";

// One request per page load, shared by every button on the page.
let supportCache: Promise<string | null> | null = null;

/** Dorjee's support WhatsApp number from the admin settings; null when none is set. */
export function useSupportWhatsApp() {
  const [number, setNumber] = useState<string | null>(null);
  useEffect(() => {
    supportCache ??= fetch(`${API_BASE}/subscription-plans/support`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((info: { whatsapp?: string | null } | null) => info?.whatsapp || null)
      .catch(() => {
        supportCache = null;
        return null;
      });
    void supportCache.then(setNumber);
  }, []);
  return number;
}

/** Floating "chat with us on WhatsApp" button for the public website pages. */
export function SupportWhatsAppButton() {
  const { t } = useI18n();
  const number = useSupportWhatsApp();
  if (!number) return null;
  return (
    <a
      href={whatsappLink(number, t("support.waMessage"))}
      target="_blank"
      rel="noreferrer"
      aria-label={t("support.whatsapp")}
      className="group fixed bottom-[calc(1.25rem+env(safe-area-inset-bottom))] right-5 z-40 flex items-center gap-2 rounded-full bg-[#25D366] p-3.5 text-white shadow-lg shadow-black/15 transition hover:bg-[#1ebe5b] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#25D366]/40 sm:px-5 sm:py-3 print:hidden"
    >
      <WhatsAppIcon className="h-6 w-6" />
      <span className="hidden text-sm font-semibold sm:inline">{t("support.whatsapp")}</span>
    </a>
  );
}
