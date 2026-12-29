"use client";

import { useState } from "react";
import { AlertCircle, Loader2, ToggleRight } from "lucide-react";
import { apiRequest } from "../lib/api";
import { getAdminToken } from "../lib/auth";

/** Same keys as the API's shops/features.ts. */
const GROUPS = [
  {
    title: "Parts of the app",
    items: [
      { key: "inventory", label: "Stock", hint: "Stock page and its API" },
      { key: "reports", label: "Statistics", hint: "Statistics page and dashboard money totals" },
      { key: "staff", label: "Staff", hint: "Staff page; existing staff can still sign in" },
      { key: "customerApp", label: "Customer app", hint: "New app connections and ordering from the app" },
      { key: "messages", label: "Customer messages", hint: "Message buttons on orders" },
      { key: "whatsapp", label: "WhatsApp", hint: "Opens WhatsApp with the message filled in", parent: "messages" },
      { key: "sms", label: "SMS from the phone", hint: "Opens the phone's SMS app with the message filled in", parent: "messages" },
    ],
  },
  {
    title: "Order fields",
    items: [
      { key: "orderPriority", label: "Priority", hint: "Off: normal; no urgent filter" },
      { key: "orderDeliveryDate", label: "Delivery date", hint: "Off: the shop's default delivery time" },
      { key: "orderAssignTailor", label: "Assign tailor", hint: "Off: unassigned" },
      { key: "orderNotes", label: "Notes", hint: "Off: none" },
      { key: "orderDiscount", label: "Discount", hint: "Off: none" },
      { key: "orderAdvance", label: "Advance payment", hint: "Off: none" },
      { key: "orderQuantity", label: "Quantity", hint: "Off: 1 piece" },
      { key: "orderFabricPrice", label: "Fabric price", hint: "Off: making charge only" },
      { key: "orderFabricYards", label: "Yards × rate", hint: "Off: full fabric price only", parent: "orderFabricPrice" },
      { key: "orderFabricPerPiece", label: "Fabric price per piece", hint: "Off: typed as the total for all pieces", parent: "orderFabricPrice" },
      { key: "orderFabricPriceTabs", label: "Per piece / total tabs", hint: "Off: not changeable per item", parent: "orderFabricPrice" },
      { key: "orderMeasurementType", label: "Measurement type", hint: "Off: taken from the body" },
      { key: "orderFabricDetails", label: "Fabric & style", hint: "Off: none of the four below" },
      { key: "orderFabricSource", label: "Fabric from", hint: "Off: customer's or shop's isn't asked", parent: "orderFabricDetails" },
      { key: "orderFabricName", label: "Fabric name", hint: "Off: none", parent: "orderFabricDetails" },
      { key: "orderFabricColor", label: "Colour", hint: "Off: none", parent: "orderFabricDetails" },
      { key: "orderStyleNotes", label: "Style notes", hint: "Off: none", parent: "orderFabricDetails" },
      { key: "orderSaveToProfile", label: "\"Save to profile\" tick box", hint: "Off: always saved" },
      { key: "orderVoice", label: "Voice entry", hint: "Off: no mic button on the order form" },
      { key: "customerAddress", label: "Customer address", hint: "Off: not asked for new customers" },
    ],
  },
] as const;

type Key = (typeof GROUPS)[number]["items"][number]["key"];
const KEYS: Key[] = GROUPS.flatMap((g) => g.items.map((i) => i.key));
export type FeatureSwitches = Partial<Record<string, boolean>>;
type Which = "adminFeatures" | "features";

function Switch({ on, label, disabled, onClick }: { on: boolean; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        on ? "bg-emerald-500" : "bg-slate-300"
      }`}
    >
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? "translate-x-5" : "translate-x-0.5"}`} />
    </button>
  );
}

/**
 * A shop's features. "Allowed" is Dorjee's switch: off means the shop can't turn
 * it on. "On in shop" is the shop's own Settings switch, which admins can set too.
 * Everything is on until someone switches it off.
 */
export default function ShopFeaturesCard({
  shopId,
  adminFeatures,
  features,
  canEdit,
  onSaved,
}: {
  shopId: string;
  adminFeatures: FeatureSwitches;
  features: FeatureSwitches;
  canEdit: boolean;
  onSaved: (saved: { adminFeatures: FeatureSwitches; features: FeatureSwitches }) => void;
}) {
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function toggle(which: Which, key: Key) {
    const current = which === "adminFeatures" ? adminFeatures : features;
    const next = { ...current, [key]: current[key] === false };
    setSaving(`${which}:${key}`);
    setError("");
    try {
      const result = await apiRequest<{ adminFeatures: FeatureSwitches; features: FeatureSwitches }>(
        `/admin/shops/${shopId}/features`,
        { method: "PUT", body: JSON.stringify({ [which]: Object.fromEntries(KEYS.map((k) => [k, next[k] !== false])) }) },
        getAdminToken() ?? undefined,
      );
      onSaved(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(null);
    }
  }

  const offCount = KEYS.filter((k) => adminFeatures[k] === false || features[k] === false).length;

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <ToggleRight className="w-4 h-4 text-slate-400" />
          Features
        </p>
        <span className="flex items-center gap-2 text-xs text-slate-400">
          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {offCount === 0 ? "Everything on" : `${offCount} off`}
        </span>
      </div>
      <div className="px-5 py-3">
        <p className="text-xs text-slate-500">
          <b className="text-slate-700">Allowed</b> is Dorjee&apos;s switch: off means the shop can&apos;t turn it on.{" "}
          <b className="text-slate-700">On in shop</b> is the shop&apos;s own switch in its Settings.
        </p>
        {GROUPS.map((group) => (
          <div key={group.title} className="mt-4">
            <div className="grid grid-cols-[1fr_auto_auto] items-end gap-x-6 border-b border-slate-100 pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <span>{group.title}</span>
              <span className="w-11 text-center">Allowed</span>
              <span className="w-11 text-center leading-tight">On in shop</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {group.items.map((item) => {
                const { key, label, hint } = item;
                const allowed = adminFeatures[key] !== false;
                const shopOn = features[key] !== false;
                const parent = "parent" in item ? item.parent : null;
                return (
                  <li key={key} className={`grid grid-cols-[1fr_auto_auto] items-center gap-x-6 py-2 ${parent ? "pl-5" : ""}`}>
                    <div className="min-w-0">
                      <p className={`text-sm font-medium ${allowed && shopOn ? "text-slate-800" : "text-slate-400"}`}>{label}</p>
                      <p className="text-xs text-slate-400">{hint}</p>
                    </div>
                    <Switch on={allowed} label={`${label}: allowed`} disabled={!canEdit || !!saving} onClick={() => void toggle("adminFeatures", key)} />
                    <Switch
                      on={allowed && shopOn}
                      label={`${label}: on in shop`}
                      disabled={!canEdit || !!saving || !allowed}
                      onClick={() => void toggle("features", key)}
                    />
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {error && (
        <p className="flex items-center gap-1.5 border-t border-slate-100 px-5 py-2.5 text-sm text-red-600">
          <AlertCircle className="w-4 h-4" /> {error}
        </p>
      )}
    </section>
  );
}
