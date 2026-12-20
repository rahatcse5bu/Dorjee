"use client";

import { useEffect, useState } from "react";
import { Lock, ToggleRight } from "lucide-react";
import { apiRequest } from "../lib/api";
import { FEATURE_GROUPS, Feature, FEATURES, FeatureSwitches } from "../lib/features";
import { useI18n } from "../lib/i18n";
import { usePermissions } from "../lib/permissions";
import { errorMessage, useSession } from "../lib/session";
import { useToast } from "./Toast";
import { cardClass, Skeleton } from "./ui";

/** On/off switches for the shop's features; each switch saves at once. */
export function FeaturesCard({ canEdit }: { canEdit: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const { refresh } = usePermissions();
  const [own, setOwn] = useState<FeatureSwitches | null>(null);
  const [locked, setLocked] = useState<FeatureSwitches>({});
  const [saving, setSaving] = useState<Feature | null>(null);

  useEffect(() => {
    void apiRequest<{ features?: FeatureSwitches; adminFeatures?: FeatureSwitches }>(`/shops/${shopId}`, {}, token)
      .then((shop) => {
        setOwn(shop.features ?? {});
        setLocked(shop.adminFeatures ?? {});
      })
      .catch(() => setOwn({}));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggle(feature: Feature) {
    if (!own) return;
    const next = { ...own, [feature]: own[feature] === false };
    setSaving(feature);
    try {
      const features = Object.fromEntries(FEATURES.map((f) => [f, next[f] !== false]));
      await apiRequest(`/shops/${shopId}`, { method: "PATCH", body: JSON.stringify({ features }) }, token);
      setOwn(next);
      await refresh();
      toast(t("features.saved"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSaving(null);
    }
  }

  return (
    <section className={`${cardClass} p-5 sm:p-6`}>
      <div className="flex items-center gap-2.5 border-b border-ink/10 pb-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal/10 text-teal">
          <ToggleRight className="h-4 w-4" />
        </div>
        <div>
          <p className="font-semibold text-ink">{t("features.title")}</p>
          <p className="text-xs text-ink/55">{t("features.sub")}</p>
        </div>
      </div>

      {!own ? (
        <Skeleton className="mt-4 h-40" />
      ) : (
        FEATURE_GROUPS.map((group) => (
          <div key={group.title} className="mt-4">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink/45">{t(group.title)}</p>
            <ul className="divide-y divide-ink/[0.06]">
              {group.items.map((item) => {
                const { key, label, hint } = item;
                const byDorjee = locked[key] === false;
                const on = !byDorjee && own[key] !== false;
                // A channel under a switched-off feature can't be used, so its switch rests.
                const parent = "parent" in item ? (item.parent as Feature) : null;
                const parentOff = !!parent && (locked[parent] === false || own[parent] === false);
                return (
                  <li key={key} className={`flex items-center justify-between gap-4 py-2.5 ${parent ? "pl-5" : ""}`}>
                    <div className="min-w-0">
                      <p className={`text-sm font-medium ${on ? "text-ink" : "text-ink/55"}`}>{t(label).replace(" (৳)", "")}</p>
                      <p className="text-xs text-ink/50">
                        {byDorjee ? (
                          <span className="inline-flex items-center gap-1 font-medium text-coral">
                            <Lock className="h-3 w-3" />
                            {t("features.lockedByAdmin")}
                          </span>
                        ) : (
                          !on && t(hint)
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={on}
                      aria-label={t(label)}
                      disabled={!canEdit || byDorjee || parentOff || saving !== null}
                      onClick={() => void toggle(key)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        on ? "bg-teal" : "bg-ink/20"
                      }`}
                    >
                      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
