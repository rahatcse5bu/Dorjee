"use client";

import { useEffect, useState } from "react";
import { GripVertical, Package, Plus, RotateCcw, Save, X } from "lucide-react";
import { apiRequest } from "../lib/api";
import { Feature } from "../lib/features";
import { dictionaries, TranslationKey, useI18n } from "../lib/i18n";
import { MATERIAL_CATEGORIES, MATERIAL_UNITS, stockLabel } from "../lib/inventory";
import { Catalog, FABRIC_SUGGESTIONS, normalizeCatalog } from "../lib/orders";
import { usePermissions } from "../lib/permissions";
import { moveItem, useReorder } from "../lib/reorder";
import { errorMessage, useSession } from "../lib/session";
import { useToast } from "./Toast";
import { Alert, btnPrimary, btnSecondary, cardClass, inputClass, Skeleton } from "./ui";

type ListKey = "stockCategories" | "stockUnits" | "fabricNames";
type Lists = Pick<Catalog, ListKey>;

const SECTIONS: Array<{
  key: ListKey;
  /** Built-in stock types and units are keys the app translates; fabric names are plain words. */
  kind?: "cat" | "unit";
  title: TranslationKey;
  hint: TranslationKey;
  defaults: readonly string[];
  feature: Feature;
  /** Fewest entries the list may keep. */
  min: number;
}> = [
  { key: "stockCategories", kind: "cat", title: "lists.categories", hint: "lists.categoriesHint", defaults: MATERIAL_CATEGORIES, feature: "inventory", min: 1 },
  { key: "stockUnits", kind: "unit", title: "lists.units", hint: "lists.unitsHint", defaults: MATERIAL_UNITS, feature: "inventory", min: 1 },
  { key: "fabricNames", title: "lists.fabrics", hint: "lists.fabricsHint", defaults: FABRIC_SUGGESTIONS, feature: "orderFabricDetails", min: 0 },
];
type Section = (typeof SECTIONS)[number];

const same = (a: readonly string[], b: readonly string[]) => JSON.stringify(a) === JSON.stringify(b);
const has = (list: readonly string[], value: string) => list.some((v) => v.toLowerCase() === value.toLowerCase());

/** A typed built-in name, in either language ("Yard", "গজ"), becomes its key so it stays translated. */
function toKey(section: Section, typed: string) {
  const kind = section.kind;
  if (!kind) return typed;
  const low = typed.toLowerCase();
  const named = (key: string) => Object.values(dictionaries).some((d) => d[`stock.${kind}.${key}` as TranslationKey]?.toLowerCase() === low);
  return section.defaults.find((key) => key === low || named(key)) ?? typed;
}

/** The shop's own stock types, units and fabric names; every shop starts from the built-in lists. */
export function StockListsCard({ canEdit }: { canEdit: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const { on } = usePermissions();
  const [lists, setLists] = useState<Lists | null>(null);
  const [saved, setSaved] = useState<Lists | null>(null);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Partial<Record<ListKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const { drag, grip } = useReorder((key, from, to) =>
    setLists((prev) => prev && { ...prev, [key]: moveItem(prev[key as ListKey], from, to) }),
  );

  useEffect(() => {
    void apiRequest<Partial<Catalog>>(`/shops/${shopId}/catalog`, {}, token)
      .then((raw) => {
        const { stockCategories, stockUnits, fabricNames } = normalizeCatalog(raw);
        setLists({ stockCategories, stockUnits, fabricNames });
        setSaved({ stockCategories, stockUnits, fabricNames });
      })
      // No editing without the shop's real lists: saving defaults over them would lose its own words.
      .catch((err) => setError(errorMessage(err, t("common.somethingWrong"))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sections = SECTIONS.filter((s) => on(s.feature));
  if (sections.length === 0) return null;

  const label = (s: Section, value: string) => (s.kind ? stockLabel(t, s.kind, value) : value);
  const setList = (key: ListKey, list: string[]) => setLists((prev) => prev && { ...prev, [key]: list });

  function add(s: Section, typed: string) {
    const text = typed.trim().replace(/\s+/g, " ");
    if (!lists || !text) return;
    const value = toKey(s, text);
    if (has(lists[s.key], value)) {
      toast(t("lists.duplicate", { name: text }), "error");
      return;
    }
    setList(s.key, [...lists[s.key], value]);
    setDrafts((d) => ({ ...d, [s.key]: "" }));
  }

  async function save() {
    if (!lists || !saved) return;
    setSaving(true);
    try {
      // Only the lists that changed: one the shop never edited keeps following the app's defaults.
      const changed = SECTIONS.filter((s) => !same(lists[s.key], saved[s.key])).map((s) => [s.key, lists[s.key]]);
      await apiRequest(`/shops/${shopId}`, { method: "PATCH", body: JSON.stringify(Object.fromEntries(changed)) }, token);
      setSaved(lists);
      toast(t("lists.saved"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSaving(false);
    }
  }

  const dirty = !!lists && !!saved && SECTIONS.some((s) => !same(lists[s.key], saved[s.key]));

  return (
    <div id="stock-lists" className={`${cardClass} scroll-mt-20 space-y-5 p-5 sm:p-6`}>
      <div className="flex items-start gap-2.5 border-b border-ink/10 pb-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
          <Package className="h-4 w-4" />
        </div>
        <div>
          <p className="font-semibold text-ink">{t("lists.title")}</p>
          <p className="mt-0.5 text-xs text-ink/55">{t("lists.sub")}</p>
        </div>
      </div>

      {error ? (
        <Alert>{error}</Alert>
      ) : !lists ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          {canEdit && (
            <p className="flex items-start gap-1.5 text-xs text-ink/55">
              <GripVertical className="mt-px h-3.5 w-3.5 shrink-0 text-ink/40" />
              {t("lists.orderHint")}
            </p>
          )}

          {sections.map((s) => {
            const list = lists[s.key];
            const draft = drafts[s.key] ?? "";
            const missing = s.defaults.filter((d) => !has(list, d));
            return (
              <div key={s.key} className="space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-ink">{t(s.title)}</p>
                    <p className="mt-0.5 text-xs text-ink/55">{t(s.hint)}</p>
                  </div>
                  {canEdit && !same(list, s.defaults) && (
                    <button
                      type="button"
                      onClick={() => setList(s.key, [...s.defaults])}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal hover:underline"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t("lists.defaults")}
                    </button>
                  )}
                </div>

                <div data-reorder-list className="flex flex-wrap gap-1.5">
                  {list.length === 0 && <p className="text-sm text-ink/45">{t("lists.none")}</p>}
                  {list.map((value, i) => {
                    const name = label(s, value);
                    const moving = drag?.list === s.key ? drag : null;
                    // A bar on the side where the dragged entry will land.
                    const landing =
                      moving && moving.over === i && moving.from !== i
                        ? moving.from < i ? "shadow-[3px_0_0_0_#177e89]" : "shadow-[-3px_0_0_0_#177e89]"
                        : "";
                    return (
                      <span
                        key={value}
                        data-reorder-index={i}
                        className={`inline-flex items-center gap-1 rounded-lg border border-teal/30 bg-teal/[0.07] p-1 text-sm font-medium text-ink ${
                          moving?.from === i ? "opacity-40" : ""
                        } ${landing}`}
                      >
                        {canEdit && list.length > 1 && (
                          <button
                            type="button"
                            {...grip(s.key, i, list.length)}
                            aria-label={t("clothTypes.move", { label: name })}
                            title={t("clothTypes.move", { label: name })}
                            className="-mr-1 inline-flex h-6 w-5 cursor-grab touch-none items-center justify-center rounded-md text-ink/30 hover:text-ink/60 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <span className="px-1">{name}</span>
                        {canEdit && list.length > s.min && (
                          <button
                            type="button"
                            aria-label={`${t("common.remove")} ${name}`}
                            onClick={() => setList(s.key, list.filter((_, j) => j !== i))}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-ink/40 hover:bg-coral/15 hover:text-coral"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>

                {canEdit && (
                  <>
                    <div className="flex gap-2">
                      <input
                        className={`${inputClass} py-2`}
                        placeholder={t("lists.addPlaceholder")}
                        aria-label={`${t("common.add")}: ${t(s.title)}`}
                        value={draft}
                        maxLength={40}
                        onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            add(s, draft);
                          }
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => add(s, draft)}
                        disabled={!draft.trim()}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal/10 px-3 text-sm font-semibold text-teal hover:bg-teal/20 disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" />
                        {t("common.add")}
                      </button>
                    </div>
                    {missing.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-ink/45">{t("lists.addBack")}</span>
                        {missing.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setList(s.key, [...list, d])}
                            className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-ink/20 px-2 py-0.5 text-xs text-ink/60 hover:border-teal hover:text-teal"
                          >
                            <Plus className="h-3 w-3" />
                            {label(s, d)}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}

          {canEdit && (
            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-ink/10 pt-4">
              {dirty && <span className="text-sm font-medium text-amber-700">{t("catalog.unsaved")}</span>}
              {dirty && (
                <button type="button" className={btnSecondary} onClick={() => setLists(saved)}>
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
