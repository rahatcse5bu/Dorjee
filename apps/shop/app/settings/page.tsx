"use client";

import { FormEvent, useEffect, useState } from "react";
import { CalendarClock, Mail, MapPin, Phone, Save, Settings2, Store, User } from "lucide-react";
import { FeaturesCard } from "../../components/FeaturesCard";
import { FacebookIcon, FacebookMemo } from "../../components/orders/ReceiptMemo";
import { MessageTemplatesCard } from "../../components/MessageTemplatesCard";
import { OrderNumberCard } from "../../components/OrderNumberCard";
import { SignatureCard } from "../../components/SignatureCard";
import { StockListsCard } from "../../components/StockListsCard";
import { useToast } from "../../components/Toast";
import { Alert, btnPrimary, cardClass, inputClass, PageHeader, Skeleton } from "../../components/ui";
import { apiRequest } from "../../lib/api";
import { clearShopMessagingInfo } from "../../lib/messages";
import { useI18n } from "../../lib/i18n";
import { usePermissions } from "../../lib/permissions";
import { errorMessage, useSession } from "../../lib/session";

interface ShopProfile {
  name: string;
  ownerName: string;
  phone: string;
  ownerPhone?: string;
  email?: string;
  address?: string;
  defaultDeliveryDays: string;
  facebookUrl: string;
  facebookMemo: FacebookMemo;
}

const emptyShop: ShopProfile = {
  name: "",
  ownerName: "",
  phone: "",
  ownerPhone: "",
  email: "",
  address: "",
  defaultDeliveryDays: "7",
  facebookUrl: "",
  facebookMemo: "off",
};
const FACEBOOK_MEMO: FacebookMemo[] = ["off", "link", "qr"];

export default function SettingsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const canEdit = usePermissions().can("settings", "manage");
  const [shop, setShop] = useState<ShopProfile>(emptyShop);
  const [saved, setSaved] = useState<ShopProfile>(emptyShop);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const result = await apiRequest<
          Omit<ShopProfile, "defaultDeliveryDays" | "facebookUrl" | "facebookMemo"> & { defaultDeliveryDays?: number; facebookUrl?: string; facebookMemo?: FacebookMemo }
        >(`/shops/${shopId}`, {}, token);
        const profile = {
          name: result.name ?? "",
          ownerName: result.ownerName ?? "",
          phone: result.phone ?? "",
          ownerPhone: result.ownerPhone ?? "",
          email: result.email ?? "",
          address: result.address ?? "",
          defaultDeliveryDays: String(result.defaultDeliveryDays ?? 7),
          facebookUrl: result.facebookUrl ?? "",
          facebookMemo: result.facebookMemo ?? "off",
        };
        setShop(profile);
        setSaved(profile);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      // "facebook.com/x" works too: the https:// is added for it.
      const facebookUrl = shop.facebookUrl.trim() && !/^https?:\/\//i.test(shop.facebookUrl.trim()) ? `https://${shop.facebookUrl.trim()}` : shop.facebookUrl.trim();
      const body = { ...shop, facebookUrl, defaultDeliveryDays: Number(shop.defaultDeliveryDays) || 0 };
      await apiRequest(`/shops/${shopId}`, { method: "PATCH", body: JSON.stringify(body) }, token);
      clearShopMessagingInfo();
      setShop({ ...shop, facebookUrl });
      setSaved({ ...shop, facebookUrl });
      toast(t("settings.updated"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSaving(false);
    }
  }

  const dirty = JSON.stringify(shop) !== JSON.stringify(saved);
  const fields = [
    { key: "name" as const, label: t("auth.shopName"), icon: Store, required: true, type: "text" },
    { key: "ownerName" as const, label: t("auth.ownerName"), icon: User, required: true, type: "text" },
    { key: "phone" as const, label: t("settings.shopPhone"), icon: Phone, required: true, type: "tel" },
    { key: "ownerPhone" as const, label: t("settings.ownerPhone"), icon: Phone, required: false, type: "tel" },
    { key: "email" as const, label: t("common.email"), icon: Mail, required: false, type: "email" },
  ];

  return (
    <section className="space-y-5">
      <PageHeader title={t("settings.title")} subtitle={t("settings.sub")} />
      {!canEdit && <Alert kind="info">{t("perm.readOnlyPage")}</Alert>}

      <form onSubmit={onSubmit} className={`${cardClass} space-y-5 p-5 sm:p-6`}>
        <fieldset disabled={!canEdit} className="space-y-5">
        <div className="flex items-center gap-2.5 border-b border-ink/10 pb-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal/10 text-teal">
            <Settings2 className="h-4 w-4" />
          </div>
          <p className="font-semibold text-ink">{t("settings.info")}</p>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(({ key, label, icon: Icon, required, type }) => (
              <label key={key} className="block space-y-1.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">
                  <Icon className="h-3 w-3" />
                  {label}
                </span>
                <input
                  className={inputClass}
                  type={type}
                  value={shop[key] ?? ""}
                  onChange={(e) => setShop((p) => ({ ...p, [key]: e.target.value }))}
                  required={required}
                />
              </label>
            ))}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">
            <MapPin className="h-3 w-3" />
            {t("common.address")}
          </span>
          <textarea
            className={`${inputClass} resize-none`}
            rows={3}
            value={shop.address ?? ""}
            onChange={(e) => setShop((p) => ({ ...p, address: e.target.value }))}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">
              <FacebookIcon className="h-3 w-3" />
              {t("settings.facebook")}
            </span>
            <input
              className={inputClass}
              inputMode="url"
              placeholder="https://facebook.com/yourshop"
              value={shop.facebookUrl}
              onChange={(e) => setShop((p) => ({ ...p, facebookUrl: e.target.value }))}
            />
            <span className="block text-xs text-ink/50">{t("settings.facebookHint")}</span>
          </label>
          <div className="space-y-1.5">
            <span className="block text-xs font-semibold text-ink/60">{t("settings.facebookMemo")}</span>
            <div role="radiogroup" aria-label={t("settings.facebookMemo")} className="flex flex-wrap gap-1 rounded-xl border border-ink/15 bg-white p-1">
              {FACEBOOK_MEMO.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={shop.facebookMemo === option}
                  disabled={option !== "off" && !shop.facebookUrl.trim()}
                  onClick={() => setShop((p) => ({ ...p, facebookMemo: option }))}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    shop.facebookMemo === option ? "bg-teal text-white" : "text-ink/60 hover:text-ink"
                  }`}
                >
                  {t(`settings.facebookMemo.${option}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="block space-y-1.5 sm:max-w-xs">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">
            <CalendarClock className="h-3 w-3" />
            {t("settings.deliveryDays")}
          </span>
          <input
            className={inputClass}
            type="number"
            inputMode="numeric"
            min={0}
            max={365}
            step={1}
            required
            value={shop.defaultDeliveryDays}
            onChange={(e) => setShop((p) => ({ ...p, defaultDeliveryDays: e.target.value }))}
          />
          <span className="block text-xs text-ink/50">{t("settings.deliveryDaysHint")}</span>
        </label>

        </fieldset>
        {canEdit && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink/10 pt-4">
          {dirty && <span className="text-sm font-medium text-amber-700">{t("catalog.unsaved")}</span>}
          <button type="submit" className={btnPrimary} disabled={!dirty || saving}>
            <Save className="h-4 w-4" />
            {t("common.saveChanges")}
          </button>
        </div>
        )}
      </form>

      <OrderNumberCard canEdit={canEdit} />

      <SignatureCard canEdit={canEdit} />

      <FeaturesCard canEdit={canEdit} />

      <StockListsCard canEdit={canEdit} />

      <MessageTemplatesCard canEdit={canEdit} />
    </section>
  );
}
