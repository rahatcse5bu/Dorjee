"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle, GripVertical, Loader2, Plus, Ruler, Save, Scissors, ToggleRight, Trash2, X } from "lucide-react";
import { apiRequest } from "../lib/api";
import { getAdminToken } from "../lib/auth";
import { moveItem, useReorder } from "../lib/reorder";

interface Catalog {
  clothTypes?: string[];
  measurementLabels?: string[];
  clothTypeMeasurements?: Record<string, string[]>;
  booleanMeasurements?: string[];
}
type Garment = { name: string; measurements: string[] };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** Yes/no names that some cloth type still uses; the API drops the rest. */
const usedOnly = (garments: Garment[], booleans: string[]) =>
  booleans.filter((b) => garments.some((g) => g.measurements.includes(b))).sort();
const snapshot = (garments: Garment[], booleans: string[]) => JSON.stringify([garments, usedOnly(garments, booleans)]);

/**
 * A shop's cloth types and the measurements each one takes. Same API and rules as
 * the shop's own Cloth types page, so the shop sees the changes there.
 */
export default function ShopCatalogCard({
  shopId,
  canEdit,
  onSaved,
}: {
  shopId: string;
  canEdit: boolean;
  onSaved: (clothTypes: string[]) => void;
}) {
  const [garments, setGarments] = useState<Garment[] | null>(null);
  const [booleans, setBooleans] = useState<string[]>([]);
  const [baseline, setBaseline] = useState("");
  const [newType, setNewType] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const { drag, grip } = useReorder((name, from, to) =>
    edit((list) => list.map((g) => (g.name === name ? { ...g, measurements: moveItem(g.measurements, from, to) } : g))),
  );

  useEffect(() => {
    apiRequest<Catalog>(`/shops/${shopId}/catalog`, {}, getAdminToken() ?? undefined)
      .then((c) => {
        // A type without its own list uses the shop-wide labels, as its orders do.
        const list = (c.clothTypes ?? []).map((name) => ({
          name,
          measurements: [...(c.clothTypeMeasurements?.[name] ?? c.measurementLabels ?? [])],
        }));
        setGarments(list);
        setBooleans(c.booleanMeasurements ?? []);
        setBaseline(snapshot(list, c.booleanMeasurements ?? []));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load cloth types"));
  }, [shopId]);

  const dirty = !!garments && snapshot(garments, booleans) !== baseline;
  const allNames = garments?.flatMap((g) => g.measurements) ?? [];

  function edit(change: (list: Garment[]) => Garment[]) {
    setGarments((list) => change(list ?? []));
    setSaved(false);
  }

  function addType() {
    const name = newType.trim();
    if (name && !garments?.some((g) => same(g.name, name))) edit((list) => [...list, { name, measurements: [] }]);
    setNewType("");
  }

  function addMeasurement(garment: string) {
    const label = (drafts[garment] ?? "").trim();
    if (!label) return;
    // Reuse another cloth type's spelling so the name stays one measurement.
    const name = allNames.find((n) => same(n, label)) ?? label;
    edit((list) =>
      list.map((g) =>
        g.name === garment && !g.measurements.some((m) => same(m, name)) ? { ...g, measurements: [...g.measurements, name] } : g,
      ),
    );
    setDrafts((d) => ({ ...d, [garment]: "" }));
  }

  function toggleKind(label: string) {
    setBooleans((prev) => (prev.includes(label) ? prev.filter((b) => b !== label) : [...prev, label]));
    setSaved(false);
  }

  async function save() {
    if (!garments) return;
    setSaving(true);
    setError("");
    try {
      const booleanMeasurements = usedOnly(garments, booleans);
      await apiRequest(
        `/shops/${shopId}/catalog/cloth-types`,
        {
          method: "PUT",
          body: JSON.stringify({
            clothTypes: garments.map((g) => g.name),
            clothTypeMeasurements: Object.fromEntries(garments.map((g) => [g.name, g.measurements])),
            booleanMeasurements,
          }),
        },
        getAdminToken() ?? undefined,
      );
      setBooleans(booleanMeasurements);
      setBaseline(snapshot(garments, booleanMeasurements));
      setSaved(true);
      onSaved(garments.map((g) => g.name));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  const input = "w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100";
  const addButton = "inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-50 px-3 text-sm font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-40";

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Scissors className="w-4 h-4 text-slate-400" />
          Cloth types &amp; measurements
        </p>
        {canEdit && garments && (
          <span className="flex items-center gap-3">
            {dirty && <span className="text-xs font-medium text-amber-700">Unsaved changes</span>}
            {saved && !dirty && (
              <span className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle className="w-3.5 h-3.5" /> Saved
              </span>
            )}
            <button
              type="button"
              onClick={() => void save()}
              disabled={!dirty || saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save
            </button>
          </span>
        )}
      </div>

      <div className="space-y-4 px-5 py-4">
        {canEdit && (
          <>
            <p className="text-xs text-slate-500">
              The shop sees these on its Cloth types page and in the order form. Click a measurement&apos;s icon to switch it
              between a number (<Ruler className="inline h-3 w-3" />) and a yes/no answer (<ToggleRight className="inline h-3 w-3" />).
              Drag a measurement by its grip (<GripVertical className="inline h-3 w-3" />) to change the order the shop&apos;s forms show.
            </p>
            <div className="flex gap-2">
              <input
                className={input}
                placeholder="New cloth type, e.g. Panjabi"
                aria-label="New cloth type"
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addType()}
              />
              <button type="button" onClick={addType} disabled={!newType.trim()} className={addButton}>
                <Plus className="w-4 h-4" /> Add type
              </button>
            </div>
          </>
        )}

        {!garments ? (
          !error && (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </p>
          )
        ) : garments.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-400">No cloth types yet.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {garments.map((garment) => (
              <div key={garment.name} className="rounded-lg border border-slate-200 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-800">
                    {garment.name}
                    <span className="ml-1.5 text-xs font-normal text-slate-400">{garment.measurements.length} measurements</span>
                  </p>
                  {canEdit && (
                    <button
                      type="button"
                      aria-label={`Remove ${garment.name}`}
                      onClick={() => edit((list) => list.filter((g) => g.name !== garment.name))}
                      className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div data-reorder-list className="mt-2.5 flex flex-wrap gap-1.5">
                  {garment.measurements.length === 0 && <p className="text-xs text-amber-700">No measurements yet.</p>}
                  {garment.measurements.map((label, i) => {
                    const yesNo = booleans.includes(label);
                    const Icon = yesNo ? ToggleRight : Ruler;
                    const moving = drag?.list === garment.name ? drag : null;
                    // A bar on the side where the dragged measurement will land.
                    const landing =
                      moving && moving.over === i && moving.from !== i
                        ? moving.from < i ? "shadow-[3px_0_0_0_#0284c7]" : "shadow-[-3px_0_0_0_#0284c7]"
                        : "";
                    return (
                      <span
                        key={label}
                        data-reorder-index={i}
                        className={`inline-flex items-center gap-1 rounded-md border px-1 py-0.5 text-xs font-medium text-slate-700 ${
                          yesNo ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"
                        } ${moving?.from === i ? "opacity-40" : ""} ${landing}`}
                      >
                        {canEdit && garment.measurements.length > 1 && (
                          <button
                            type="button"
                            {...grip(garment.name, i, garment.measurements.length)}
                            aria-label={`Move ${label}: drag, or use the arrow keys`}
                            title="Drag to reorder (or use the arrow keys)"
                            className="-mr-1 cursor-grab touch-none rounded p-0.5 text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canEdit ? (
                          <button
                            type="button"
                            title={yesNo ? "Yes/no answer: click for a number" : "Number: click for a yes/no answer"}
                            aria-label={`${label}: switch between number and yes/no`}
                            onClick={() => toggleKind(label)}
                            className={`rounded p-0.5 hover:bg-white ${yesNo ? "text-amber-600" : "text-slate-400"}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <Icon className={`w-3.5 h-3.5 ${yesNo ? "text-amber-600" : "text-slate-400"}`} />
                        )}
                        {label}
                        {canEdit && (
                          <button
                            type="button"
                            aria-label={`Remove ${label} from ${garment.name}`}
                            onClick={() =>
                              edit((list) =>
                                list.map((g) => (g.name === garment.name ? { ...g, measurements: g.measurements.filter((m) => m !== label) } : g)),
                              )
                            }
                            className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>

                {canEdit && (
                  <div className="mt-3 flex gap-2">
                    <input
                      className={input}
                      placeholder="Add measurement, e.g. Chest"
                      aria-label={`Add measurement to ${garment.name}`}
                      value={drafts[garment.name] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [garment.name]: e.target.value }))}
                      onKeyDown={(e) => e.key === "Enter" && addMeasurement(garment.name)}
                    />
                    <button
                      type="button"
                      onClick={() => addMeasurement(garment.name)}
                      disabled={!(drafts[garment.name] ?? "").trim()}
                      aria-label={`Add measurement to ${garment.name}`}
                      className={addButton}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p className="flex items-center gap-1.5 border-t border-slate-100 px-5 py-2.5 text-sm text-red-600">
          <AlertCircle className="w-4 h-4" /> {error}
        </p>
      )}
    </section>
  );
}
