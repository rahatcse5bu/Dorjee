"use client";

import { useState } from "react";
import { Check, Mic, Palette, Plus, Ruler, Scissors, Trash2, X } from "lucide-react";
import { useI18n } from "../../lib/i18n";
import { usePermissions } from "../../lib/permissions";
import {
  Catalog,
  Customer,
  isBooleanLabel,
  labelsForType,
  measurementRows,
  OrderItem,
  priceParts,
  rowsToMeasurements,
  savedForType,
} from "../../lib/orders";
import { btnIcon, inputClass } from "../ui";
import { MeasurementInput } from "./MeasurementField";
import { NewClothTypePanel } from "./NewClothTypePanel";

export interface DraftItem {
  /** Tracks which past order item this draft was copied from during reorder (`<orderId>:<index>`). */
  sourceKey?: string;
  clothType: string;
  /** Making charge (mojuri) per piece. */
  making: string;
  /** Fabric price per piece; worked out from yards × rate when both are filled. */
  fabricPrice: string;
  /** The typed fabric price is for all pieces together, not each one. Form only; orders store per piece. */
  fabricTotal?: boolean;
  fabricQty: string;
  fabricRate: string;
  quantity: string;
  rows: Array<{ label: string; value: string }>;
  /** নেওয়া মাপ (body) or তৈরি মাপ (from a ready garment). */
  measurementType: "taken" | "ready";
  fabricSource: "" | "customer" | "shop";
  fabric: string;
  color: string;
  colorHex: string;
  styleNotes: string;
}

const EMPTY_DETAILS = { fabricSource: "" as const, fabric: "", color: "", colorHex: "", styleNotes: "" };

/** A new item for a cloth type, pre-filled with the customer's saved measurements for it. */
export function newDraftItem(catalog: Catalog, customer: Customer | null | undefined, clothType: string): DraftItem {
  return {
    clothType,
    making: "",
    fabricPrice: "",
    fabricQty: "",
    fabricRate: "",
    quantity: "1",
    rows: measurementRows(labelsForType(catalog, clothType), savedForType(catalog, customer, clothType)),
    measurementType: "taken",
    ...EMPTY_DETAILS,
  };
}

/** A saved item as a form item; `fabricTotal` shows its per-piece fabric price as the total for all pieces. */
export function itemToDraft(item: OrderItem, catalog: Catalog, fabricTotal = false): DraftItem {
  return {
    clothType: item.clothType,
    ...(() => {
      const parts = priceParts(item);
      const str = (n?: number) => (n === undefined || n === null ? "" : String(n));
      return {
        making: item.price === undefined ? "" : str(parts.making),
        // Saved orders hold the price per piece.
        fabricPrice: parts.fabric ? str(fabricTotal ? round2(parts.fabric * (item.quantity || 1)) : parts.fabric) : "",
        fabricTotal,
        fabricQty: str(parts.fabricQty),
        fabricRate: str(parts.fabricRate),
      };
    })(),
    quantity: String(item.quantity || 1),
    rows: measurementRows(labelsForType(catalog, item.clothType), item.measurements),
    measurementType: item.measurementType === "ready" ? "ready" : "taken",
    fabricSource: item.fabricSource ?? "",
    fabric: item.fabric ?? "",
    color: item.color ?? "",
    colorHex: item.colorHex ?? "",
    styleNotes: item.styleNotes ?? "",
  };
}

/**
 * Switches an item to another cloth type: shows that type's measurements, keeping
 * values the user typed for labels both types share and the item's custom rows.
 */
export function retarget(item: DraftItem, clothType: string, catalog: Catalog, customer?: Customer | null): DraftItem {
  const oldLabels = labelsForType(catalog, item.clothType);
  const newLabels = labelsForType(catalog, clothType);
  if (oldLabels.join("|") === newLabels.join("|")) return { ...item, clothType };

  // Only values the user entered travel across; pre-filled ones are replaced by the
  // new garment's saved values (a shirt's Length is not a pant's Length).
  const oldSaved = savedForType(catalog, customer, item.clothType);
  const typed = Object.fromEntries(
    item.rows
      .filter((r) => r.value.trim() !== "" && r.value !== String(oldSaved[r.label] ?? ""))
      .map((r) => [r.label, r.value]),
  );
  const values = { ...savedForType(catalog, customer, clothType) };
  for (const label of newLabels) if (typed[label] !== undefined) values[label] = typed[label];
  const customRows = item.rows.filter((r) => !oldLabels.includes(r.label) && !newLabels.includes(r.label));
  return { ...item, clothType, rows: [...measurementRows(newLabels, values), ...customRows] };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const filled = (v: string) => v.trim() !== "";

/** Fabric price per piece: yards × rate when both are filled, otherwise the price typed in (a total is split over the pieces). */
export function draftFabricPrice(d: Pick<DraftItem, "fabricPrice" | "fabricTotal" | "fabricQty" | "fabricRate" | "fabricSource" | "quantity">) {
  if (d.fabricSource === "customer") return 0;
  if (filled(d.fabricQty) && filled(d.fabricRate)) return round2(Number(d.fabricQty) * Number(d.fabricRate));
  if (!filled(d.fabricPrice)) return 0;
  return d.fabricTotal ? round2(Number(d.fabricPrice) / (Number(d.quantity) || 1)) : Number(d.fabricPrice);
}

/** Price per piece: making charge + fabric. */
export function draftUnitPrice(d: DraftItem) {
  return round2((Number(d.making) || 0) + (draftFabricPrice(d) || 0));
}

export type ItemValidationError = "orderForm.errItems" | "orderForm.errClothType" | "orderForm.errPrice" | "orderForm.errQty";

/** Converts editor drafts into API items, or returns the first validation problem. */
export function draftsToItems(drafts: DraftItem[]): OrderItem[] | ItemValidationError {
  if (drafts.length === 0) return "orderForm.errItems";
  const items: OrderItem[] = [];
  for (const draft of drafts) {
    const clothType = draft.clothType.trim();
    const making = draft.making.trim() === "" ? NaN : Number(draft.making);
    const fabricPrice = draftFabricPrice(draft);
    const byLength = draft.fabricSource !== "customer" && filled(draft.fabricQty) && filled(draft.fabricRate);
    const quantity = Number(draft.quantity || 1);
    if (!clothType) return "orderForm.errClothType";
    if (Number.isNaN(making) || making < 0 || Number.isNaN(fabricPrice) || fabricPrice < 0) return "orderForm.errPrice";
    if (byLength && (Number(draft.fabricQty) < 0 || Number(draft.fabricRate) < 0)) return "orderForm.errPrice";
    if (!Number.isInteger(quantity) || quantity < 1) return "orderForm.errQty";
    items.push({
      clothType,
      price: round2(making + fabricPrice),
      makingCharge: making,
      fabricPrice,
      ...(byLength ? { fabricQty: Number(draft.fabricQty), fabricRate: Number(draft.fabricRate) } : {}),
      quantity,
      measurements: rowsToMeasurements(draft.rows),
      measurementType: draft.measurementType,
      fabricSource: draft.fabricSource || undefined,
      fabric: draft.fabric.trim() || undefined,
      color: draft.color.trim() || undefined,
      colorHex: draft.colorHex || undefined,
      styleNotes: draft.styleNotes.trim() || undefined,
    });
  }
  return items;
}

export function draftsTotal(drafts: DraftItem[]) {
  return drafts.reduce((sum, d) => sum + draftUnitPrice(d) * (Number(d.quantity) || 1), 0);
}

export function ItemsEditor({
  items,
  onChange,
  catalog,
  customer,
  prefillHint = true,
  allowEmpty = false,
  onCatalogChange,
  activeIndex,
  onActivate,
}: {
  items: DraftItem[];
  onChange: (items: DraftItem[]) => void;
  catalog: Catalog;
  /** The order's customer; their saved measurements pre-fill new items. */
  customer?: Customer | null;
  /** Shows the "filled from saved measurements" note; off when editing an existing order. */
  prefillHint?: boolean;
  /** Lets the user remove down to 0 items (used when picking items from a past order). */
  allowEmpty?: boolean;
  /** Lets the user add a cloth type from the order form; the editor passes up the saved catalog. */
  onCatalogChange?: (catalog: Catalog) => void;
  /** The item voice entry is filling: highlighted, and marked so the form can scroll to it. */
  activeIndex?: number;
  /** Tapping into an item makes it the one voice fills. */
  onActivate?: (index: number) => void;
}) {
  const { t, money, digits } = useI18n();
  const { can, on } = usePermissions();
  const canAddType = can("catalog", "manage") && !!onCatalogChange;
  // The item whose "new cloth type" form is open.
  const [addingTypeFor, setAddingTypeFor] = useState<number | null>(null);
  const clothTypes = catalog.clothTypes;

  function update(index: number, patch: Partial<DraftItem>) {
    onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function changeType(index: number, clothType: string) {
    onChange(items.map((item, i) => (i === index ? retarget(item, clothType, catalog, customer) : item)));
  }

  function updateRow(index: number, rowIndex: number, patch: Partial<{ label: string; value: string }>) {
    const item = items[index];
    update(index, { rows: item.rows.map((row, r) => (r === rowIndex ? { ...row, ...patch } : row)) });
  }

  return (
    <div className="space-y-3">
      {items.map((item, index) => {
        const fabricPrice = draftFabricPrice(item);
        const lineTotal = draftUnitPrice(item) * (Number(item.quantity) || 1);
        const byLength = filled(item.fabricQty) && filled(item.fabricRate);
        const pieces = Number(item.quantity) || 1;
        // Until set on the item, the shop's setting decides.
        const fabricTotal = item.fabricTotal ?? !on("orderFabricPerPiece");
        const asTotal = fabricTotal && !byLength;
        return (
          <div
            key={index}
            data-voice-item={index === activeIndex ? "" : undefined}
            onFocus={onActivate && (() => onActivate(index))}
            className={`rounded-xl border p-4 ${
              index === activeIndex ? "scroll-mt-48 border-teal/50 bg-teal/[0.03] ring-2 ring-teal/15" : "border-ink/10 bg-paper/50"
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink/50">
                <Scissors className="h-3.5 w-3.5 text-teal" />
                {t("orderForm.item", { n: index + 1 })}
                {index === activeIndex && <Mic className="h-3.5 w-3.5 text-coral" aria-label={t("voice.title")} />}
              </span>
              <div className="flex items-center gap-2">
                {lineTotal > 0 && <span className="text-sm font-semibold text-ink">{money(lineTotal)}</span>}
                {(allowEmpty || items.length > 1) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddingTypeFor(null);
                      onChange(items.filter((_, i) => i !== index));
                    }}
                    className={`${btnIcon} h-8 w-8 hover:bg-coral/10 hover:text-coral`}
                    aria-label={t("common.remove")}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Cloth type chips for one-tap selection */}
            {(clothTypes.length > 0 || canAddType) && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {clothTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => changeType(index, type)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      item.clothType === type
                        ? "border-teal bg-teal text-white"
                        : "border-ink/15 bg-white text-ink/70 hover:border-teal/40 hover:text-teal"
                    }`}
                  >
                    {type}
                  </button>
                ))}
                {canAddType && addingTypeFor !== index && (
                  <button
                    type="button"
                    onClick={() => setAddingTypeFor(index)}
                    className="inline-flex items-center gap-1 rounded-full border border-dashed border-teal/50 px-3 py-1 text-xs font-semibold text-teal transition hover:border-teal hover:bg-teal/5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {t("quickType.button")}
                  </button>
                )}
              </div>
            )}

            {canAddType && addingTypeFor === index && (
              <NewClothTypePanel
                catalog={catalog}
                onCancel={() => setAddingTypeFor(null)}
                onCreated={(saved, clothType) => {
                  onCatalogChange?.(saved);
                  onChange(items.map((it, i) => (i === index ? retarget(it, clothType, saved, customer) : it)));
                  setAddingTypeFor(null);
                }}
              />
            )}

            <div className="grid grid-cols-6 gap-2">
              <label className="col-span-6 sm:col-span-3">
                <span className="mb-1 block truncate text-[11px] font-medium text-ink/55">{t("orderForm.clothType")}</span>
                <input
                  className={inputClass}
                  placeholder={t("orderForm.clothType")}
                  list="dorjee-cloth-types"
                  value={item.clothType}
                  onChange={(e) => changeType(index, e.target.value)}
                />
              </label>
              <label className={on("orderQuantity") ? "col-span-4 sm:col-span-2" : "col-span-6 sm:col-span-3"}>
                <span className="mb-1 block truncate text-[11px] font-medium text-ink/55">{t("price.making")} <span className="text-ink/35">({t("price.perPiece")})</span></span>
                <input
                  className={inputClass}
                  placeholder={`${t("price.making")} (৳)`}
                  title={`${t("price.making")} · ${t("price.perPiece")}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step={0.01}
                  value={item.making}
                  onChange={(e) => update(index, { making: e.target.value })}
                />
              </label>
              {on("orderQuantity") && (
              <label className="col-span-2 sm:col-span-1">
                <span className="mb-1 block truncate text-[11px] font-medium text-ink/55">{t("orderForm.qty")}</span>
                <input
                  className={inputClass}
                  placeholder={t("orderForm.qty")}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={item.quantity}
                  onChange={(e) => update(index, { quantity: e.target.value })}
                />
              </label>
              )}
            </div>

            {/* Fabric price: only when the shop supplies the fabric */}
            {!on("orderFabricPrice") ? null : item.fabricSource === "customer" ? (
              <p className="mt-2 text-[11px] text-ink/45">{t("price.ownFabric")}</p>
            ) : (
              <div className="mt-2 rounded-lg bg-brass/[0.06] p-2.5 ring-1 ring-inset ring-brass/15">
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                  <span className="text-[11px] font-semibold text-[#8a5f28]">{t("price.fabric")}</span>
                  {on("orderFabricYards") && <span className="text-[10px] text-ink/45">{t("price.fabricHint")}</span>}
                  {pieces > 1 && !byLength && on("orderFabricPriceTabs") && (
                    <div role="radiogroup" aria-label={t("price.fabric")} className="ml-auto flex gap-0.5 rounded-lg bg-white p-0.5 ring-1 ring-inset ring-brass/20">
                      {[false, true].map((total) => (
                        <button
                          key={String(total)}
                          type="button"
                          role="radio"
                          aria-checked={asTotal === total}
                          // The amount is converted, so the price stays the same when switching.
                          onClick={() =>
                            asTotal !== total &&
                            update(index, {
                              fabricTotal: total,
                              fabricPrice: filled(item.fabricPrice) ? String(round2(total ? Number(item.fabricPrice) * pieces : Number(item.fabricPrice) / pieces)) : "",
                            })
                          }
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${asTotal === total ? "bg-brass text-white" : "text-ink/55"}`}
                        >
                          {total ? t("price.allPieces", { n: digits(String(pieces)) }) : t("price.perPiece")}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className={`grid items-center gap-x-1.5 gap-y-0.5 ${on("orderFabricYards") ? "grid-cols-[1fr_auto_1fr_auto_1.2fr]" : "grid-cols-1 sm:max-w-xs"}`}>
                  {on("orderFabricYards") && (
                    <>
                      <span className="truncate text-[10px] font-medium text-ink/50">{t("price.yards")}</span>
                      <span />
                      <span className="truncate text-[10px] font-medium text-ink/50">{t("price.rate")}</span>
                      <span />
                    </>
                  )}
                  <span className="truncate text-[10px] font-medium text-ink/50">{t("price.fabric")} ({asTotal ? t("price.allPieces", { n: digits(String(pieces)) }) : t("price.perPiece")})</span>
                  {on("orderFabricYards") && (
                  <>
                  <input
                    className={`${inputClass} py-2`}
                    aria-label={t("price.yards")}
                    placeholder={t("price.yards")}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    value={item.fabricQty}
                    onChange={(e) => update(index, { fabricQty: e.target.value })}
                  />
                  <span className="text-xs text-ink/40">×</span>
                  <input
                    className={`${inputClass} py-2`}
                    aria-label={t("price.rate")}
                    placeholder={t("price.rate")}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    value={item.fabricRate}
                    onChange={(e) => update(index, { fabricRate: e.target.value })}
                  />
                  <span className="text-xs text-ink/40">=</span>
                  </>
                  )}
                  <input
                    className={`${inputClass} py-2 font-semibold ${byLength ? "bg-ink/[0.03]" : ""}`}
                    aria-label={t("price.fabric")}
                    placeholder={`${t("price.fabricShort")} (৳)`}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step={0.01}
                    value={byLength ? String(fabricPrice) : item.fabricPrice}
                    // Typing a full price replaces yards × rate.
                    onChange={(e) => update(index, { fabricPrice: e.target.value, fabricTotal, fabricQty: "", fabricRate: "" })}
                  />
                </div>
              </div>
            )}

            {(Number(item.making) > 0 || fabricPrice > 0) && (
              <p className="mt-1.5 text-right text-[11px] text-ink/55">
                {asTotal && pieces > 1 ? (
                  // Read the way it was typed: making × pieces, plus the fabric total.
                  <>
                    {t("price.making")} {money(Number(item.making) || 0)} × {digits(String(pieces))}
                    {fabricPrice > 0 && <> + {t("price.fabricShort")} {money(Number(item.fabricPrice) || 0)}</>}
                  </>
                ) : (
                  <>
                    {t("price.making")} {money(Number(item.making) || 0)}
                    {fabricPrice > 0 && <> + {t("price.fabricShort")} {money(fabricPrice)}</>}
                    {pieces > 1 && <> · × {item.quantity}</>}
                  </>
                )}
              </p>
            )}

            {/* Measurements */}
            <div className="mt-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink/60">
                  <Ruler className="h-3.5 w-3.5" />
                  {t("orderForm.measurements")}
                </span>
                {prefillHint && Object.keys(savedForType(catalog, customer, item.clothType)).length > 0 && <span className="text-[11px] font-medium text-teal">{t("orderForm.prefilled")}</span>}
              </div>
              {/* Where the measurements came from: the body, or a garment the customer brought. */}
              {on("orderMeasurementType") && (
              <div className="mb-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={t("mtype.label")}>
                {(["taken", "ready"] as const).map((type) => {
                  const on = item.measurementType === type;
                  return (
                    <button
                      key={type}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => update(index, { measurementType: type })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        on ? "border-teal bg-teal/[0.08] text-teal" : "border-ink/15 bg-white text-ink/55 hover:border-ink/25 hover:text-ink"
                      }`}
                    >
                      <span
                        className={`flex h-4 w-4 items-center justify-center rounded border ${on ? "border-teal bg-teal text-white" : "border-ink/25 bg-white"}`}
                      >
                        {on && <Check className="h-3 w-3" strokeWidth={3} />}
                      </span>
                      {t(`mtype.${type}`)}
                    </button>
                  );
                })}
              </div>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {item.rows.map((row, rowIndex) => {
                  const isCatalogLabel = labelsForType(catalog, item.clothType).includes(row.label);
                  return (
                    <div key={rowIndex} className="relative">
                      {isCatalogLabel && isBooleanLabel(catalog, row.label) ? (
                        // A div, not a label: a label would forward clicks on its text to the first button.
                        <div>
                          <span className="mb-1 block truncate text-[11px] font-medium text-ink/55">{row.label}</span>
                          <MeasurementInput
                            label={row.label}
                            boolean
                            value={row.value}
                            onChange={(value) => updateRow(index, rowIndex, { value })}
                          />
                        </div>
                      ) : isCatalogLabel ? (
                        <label className="block">
                          <span className="mb-1 block truncate text-[11px] font-medium text-ink/55">{row.label}</span>
                          <MeasurementInput
                            label={row.label}
                            boolean={false}
                            value={row.value}
                            onChange={(value) => updateRow(index, rowIndex, { value })}
                          />
                        </label>
                      ) : (
                        <div className="space-y-1">
                          <input
                            className="w-full border-0 border-b border-dashed border-ink/20 bg-transparent px-0 py-0 text-[11px] font-medium text-ink/55 focus:ring-0"
                            placeholder={t("orderForm.measurementLabel")}
                            value={row.label}
                            onChange={(e) => updateRow(index, rowIndex, { label: e.target.value })}
                          />
                          <div className="flex gap-1">
                            <input
                              className={`${inputClass} py-2`}
                              placeholder={t("orderForm.measurementValue")}
                              value={row.value}
                              onChange={(e) => updateRow(index, rowIndex, { value: e.target.value })}
                            />
                            <button
                              type="button"
                              onClick={() => update(index, { rows: item.rows.filter((_, r) => r !== rowIndex) })}
                              className={`${btnIcon} h-auto w-8 hover:text-coral`}
                              aria-label={t("common.remove")}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => update(index, { rows: [...item.rows, { label: "", value: "" }] })}
                  className="flex min-h-[58px] items-center justify-center gap-1 rounded-xl border border-dashed border-ink/20 text-xs font-medium text-ink/50 transition hover:border-teal/40 hover:text-teal"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("orderForm.addMeasurement")}
                </button>
              </div>
            </div>

            {/* Fabric & style */}
            {on("orderFabricDetails") && (on("orderFabricSource") || on("orderFabricName") || on("orderFabricColor") || on("orderStyleNotes")) && (
            <div className="mt-4 border-t border-ink/10 pt-3">
              <span className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-ink/60">
                <Palette className="h-3.5 w-3.5" />
                {t("item.fabricStyle")}
              </span>
              <div className="grid gap-2 sm:grid-cols-2">
                {on("orderFabricSource") && (
                <div className="sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-medium text-ink/55">{t("item.fabricSource")}</span>
                  <div className="inline-flex overflow-hidden rounded-lg ring-1 ring-inset ring-ink/15" role="radiogroup" aria-label={t("item.fabricSource")}>
                    {(["customer", "shop"] as const).map((source) => {
                      const on = item.fabricSource === source;
                      return (
                        <button
                          key={source}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          onClick={() => update(index, { fabricSource: on ? "" : source })}
                          className={`px-3 py-1.5 text-xs font-semibold transition ${
                            on ? "bg-teal text-white" : "bg-white text-ink/60 hover:text-teal"
                          }`}
                        >
                          {t(source === "customer" ? "item.source.customer" : "item.source.shop")}
                        </button>
                      );
                    })}
                  </div>
                </div>
                )}
                {on("orderFabricName") && (
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-ink/55">{t("item.fabric")}</span>
                  <input
                    className={`${inputClass} py-2`}
                    list="dorjee-fabrics"
                    placeholder={t("item.fabricPlaceholder")}
                    value={item.fabric}
                    onChange={(e) => update(index, { fabric: e.target.value })}
                  />
                </label>
                )}
                {on("orderFabricColor") && (
                <div>
                  <span className="mb-1 block text-[11px] font-medium text-ink/55">{t("item.color")}</span>
                  <div className="flex gap-1.5">
                    <input
                      className={`${inputClass} py-2`}
                      aria-label={t("item.color")}
                      placeholder={t("item.colorPlaceholder")}
                      value={item.color}
                      onChange={(e) => update(index, { color: e.target.value })}
                    />
                    <label
                      title={t("item.pickColor")}
                      className="relative flex h-[38px] w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-ink/15 bg-white"
                      style={item.colorHex ? { backgroundColor: item.colorHex } : undefined}
                    >
                      {!item.colorHex && <Palette className="h-4 w-4 text-ink/40" />}
                      <input
                        type="color"
                        aria-label={t("item.pickColor")}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        value={item.colorHex || "#177e89"}
                        onChange={(e) => update(index, { colorHex: e.target.value })}
                      />
                    </label>
                    {item.colorHex && (
                      <button
                        type="button"
                        className={`${btnIcon} h-[38px] w-8`}
                        aria-label={t("item.clearColor")}
                        onClick={() => update(index, { colorHex: "" })}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                )}
                {on("orderStyleNotes") && (
                <label className="block sm:col-span-2">
                  <span className="mb-1 block text-[11px] font-medium text-ink/55">{t("item.styleNotes")}</span>
                  <input
                    className={`${inputClass} py-2`}
                    placeholder={t("item.stylePlaceholder")}
                    value={item.styleNotes}
                    onChange={(e) => update(index, { styleNotes: e.target.value })}
                  />
                </label>
                )}
              </div>
            </div>
            )}
          </div>
        );
      })}

      {items.length === 0 && (
        <p className="rounded-xl border border-dashed border-ink/15 bg-paper/40 px-4 py-4 text-center text-sm text-ink/55">
          {t("reorder.noneSelected")}
        </p>
      )}

      <button
        type="button"
        onClick={() =>
          onChange([...items, newDraftItem(catalog, customer, clothTypes[0] ?? "")])
        }
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-teal/40 py-3 text-sm font-medium text-teal transition hover:border-teal hover:bg-teal/5"
      >
        <Plus className="h-4 w-4" />
        {t("orderForm.addItem")}
      </button>

      <datalist id="dorjee-fabrics">
        {catalog.fabricNames.map((fabric) => (
          <option key={fabric} value={fabric} />
        ))}
      </datalist>

      <datalist id="dorjee-cloth-types">
        {clothTypes.map((type) => (
          <option key={type} value={type} />
        ))}
      </datalist>
    </div>
  );
}
