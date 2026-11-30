"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle, Loader2, Plus, Ticket, Trash2, X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { getAdminToken, getAdminUser } from "../../lib/auth";

interface Coupon {
  _id: string;
  code: string;
  discountType: "percent" | "fixed";
  value: number;
  shopId: string | null;
  shopName: string | null;
  planCodes: string[];
  maxUses: number | null;
  perShopLimit: number;
  expiresAt: string | null;
  active: boolean;
  note?: string;
  usedCount: number;
  createdAt: string;
}

interface ShopOption {
  _id: string;
  name: string;
  phone?: string;
}

const PLANS = [
  { code: "MONTHLY", label: "1 month" },
  { code: "QUARTERLY", label: "3 months" },
  { code: "HALF_YEARLY", label: "6 months" },
  { code: "YEARLY", label: "1 year" },
];

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20";

const emptyForm = {
  code: "",
  discountType: "percent" as "percent" | "fixed",
  value: "",
  shopId: "",
  planCodes: [] as string[],
  maxUses: "",
  perShopLimit: "1",
  expiresAt: "",
  note: "",
};

/** A random, easy-to-read code such as EID-7K2Q. */
function randomCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-BD", { day: "2-digit", month: "short", year: "numeric" });

export default function CouponsPage() {
  const [coupons, setCoupons] = useState<Coupon[] | null>(null);
  const [shops, setShops] = useState<ShopOption[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [canEdit, setCanEdit] = useState(false);
  const token = () => getAdminToken() ?? undefined;

  const load = useCallback(async () => {
    try {
      const [couponResult, shopResult] = await Promise.all([
        apiRequest<Coupon[]>("/admin/coupons", {}, token()),
        apiRequest<ShopOption[]>("/shops", {}, token()).catch(() => []),
      ]);
      setCoupons(couponResult);
      setShops(shopResult);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load coupons");
    }
  }, []);

  useEffect(() => {
    setCanEdit(["super_admin", "admin_finance"].includes(getAdminUser()?.role ?? ""));
    void load();
  }, [load]);

  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(""), 3500);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      await apiRequest(
        "/admin/coupons",
        {
          method: "POST",
          body: JSON.stringify({
            code: form.code,
            discountType: form.discountType,
            value: Number(form.value),
            ...(form.shopId ? { shopId: form.shopId } : {}),
            planCodes: form.planCodes,
            ...(form.maxUses ? { maxUses: Number(form.maxUses) } : {}),
            perShopLimit: Number(form.perShopLimit || 1),
            // End of the chosen day, in the admin's time zone.
            ...(form.expiresAt ? { expiresAt: new Date(`${form.expiresAt}T23:59:59`).toISOString() } : {}),
            ...(form.note.trim() ? { note: form.note.trim() } : {}),
          }),
        },
        token(),
      );
      flash(`Coupon ${form.code.toUpperCase()} created`);
      setForm(emptyForm);
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not create the coupon");
    } finally {
      setSaving(false);
    }
  }

  async function toggle(coupon: Coupon) {
    try {
      await apiRequest(`/admin/coupons/${coupon._id}`, { method: "PATCH", body: JSON.stringify({ active: !coupon.active }) }, token());
      setCoupons((list) => list?.map((c) => (c._id === coupon._id ? { ...c, active: !c.active } : c)) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the coupon");
    }
  }

  async function remove(coupon: Coupon) {
    if (!window.confirm(`Delete coupon ${coupon.code}?`)) return;
    try {
      await apiRequest(`/admin/coupons/${coupon._id}`, { method: "DELETE" }, token());
      setCoupons((list) => list?.filter((c) => c._id !== coupon._id) ?? null);
      flash(`Coupon ${coupon.code} deleted`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the coupon");
    }
  }

  const preview = useMemo(() => {
    const v = Number(form.value);
    if (!v) return "";
    const off = form.discountType === "percent" ? `${v}% off` : `৳${v.toLocaleString()} off`;
    const who = form.shopId ? `only ${shops.find((s) => s._id === form.shopId)?.name ?? "one shop"}` : "any shop";
    const plans = form.planCodes.length ? PLANS.filter((p) => form.planCodes.includes(p.code)).map((p) => p.label).join(", ") : "every plan";
    const free = form.discountType === "percent" && v >= 100 ? " — free: the plan activates without payment." : "";
    return `${off} · ${who} · ${plans}${free}`;
  }, [form, shops]);

  const describe = (c: Coupon) => (c.discountType === "percent" ? `${c.value}% off` : `৳${c.value.toLocaleString()} off`);
  const expired = (c: Coupon) => !!c.expiresAt && new Date(c.expiresAt).getTime() < Date.now();
  const usedUp = (c: Coupon) => !!c.maxUses && c.usedCount >= c.maxUses;

  return (
    <div className="max-w-6xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-800">Coupons</h1>
          <p className="mt-1 text-sm text-slate-500">Discount codes for subscription payments. Give one to everyone, or to a single shop.</p>
        </div>
        {canEdit && !formOpen && (
          <button
            type="button"
            onClick={() => {
              setForm({ ...emptyForm, code: randomCode() });
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-700"
          >
            <Plus className="h-4 w-4" />
            New coupon
          </button>
        )}
      </div>

      {notice && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <CheckCircle className="h-4 w-4" />
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      )}

      {formOpen && (
        <form onSubmit={create} className="mb-6 rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Ticket className="h-4 w-4 text-sky-600" />
              New coupon
            </p>
            <button type="button" onClick={() => setFormOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Code</span>
              <input
                className={`${inputClass} mt-1 font-mono uppercase`}
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                pattern="^[A-Za-z0-9_\-]{3,30}$"
                title="3–30 letters, numbers, - or _"
                required
              />
            </label>
            <div>
              <span className="text-xs font-semibold text-slate-500">Discount</span>
              <div className="mt-1 flex gap-1.5">
                <select
                  className={`${inputClass} w-24`}
                  value={form.discountType}
                  onChange={(e) => setForm((f) => ({ ...f, discountType: e.target.value as "percent" | "fixed" }))}
                  aria-label="Discount type"
                >
                  <option value="percent">%</option>
                  <option value="fixed">৳ off</option>
                </select>
                <input
                  className={inputClass}
                  type="number"
                  min={1}
                  max={form.discountType === "percent" ? 100 : 1000000}
                  step={1}
                  value={form.value}
                  onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                  placeholder={form.discountType === "percent" ? "e.g. 20" : "e.g. 200"}
                  aria-label="Discount value"
                  required
                />
              </div>
            </div>
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold text-slate-500">Who can use it</span>
              <select className={`${inputClass} mt-1`} value={form.shopId} onChange={(e) => setForm((f) => ({ ...f, shopId: e.target.value }))}>
                <option value="">Any shop</option>
                {shops.map((shop) => (
                  <option key={shop._id} value={shop._id}>
                    Only {shop.name}
                    {shop.phone ? ` (${shop.phone})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <div className="sm:col-span-2">
              <span className="text-xs font-semibold text-slate-500">Plans (none selected = all plans)</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {PLANS.map((plan) => {
                  const on = form.planCodes.includes(plan.code);
                  return (
                    <button
                      key={plan.code}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({ ...f, planCodes: on ? f.planCodes.filter((c) => c !== plan.code) : [...f.planCodes, plan.code] }))
                      }
                      className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-sky-600 bg-sky-600 text-white" : "border-slate-200 text-slate-600 hover:border-slate-300"}`}
                    >
                      {plan.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Total uses (blank = no limit)</span>
              <input className={`${inputClass} mt-1`} type="number" min={1} value={form.maxUses} onChange={(e) => setForm((f) => ({ ...f, maxUses: e.target.value }))} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Uses per shop</span>
              <input className={`${inputClass} mt-1`} type="number" min={1} value={form.perShopLimit} onChange={(e) => setForm((f) => ({ ...f, perShopLimit: e.target.value }))} required />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-500">Expires (optional)</span>
              <input className={`${inputClass} mt-1`} type="date" value={form.expiresAt} onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))} />
            </label>
            <label className="block lg:col-span-4">
              <span className="text-xs font-semibold text-slate-500">Note for admins (not shown to the shop)</span>
              <input className={`${inputClass} mt-1`} value={form.note} maxLength={200} placeholder="e.g. Given to Rahim at the Mirpur meet-up" onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-3">
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Create coupon
            </button>
            {preview && <p className="text-xs text-slate-500">{preview}</p>}
            {formError && (
              <span className="flex items-center gap-1.5 text-sm text-red-600">
                <AlertCircle className="h-4 w-4" /> {formError}
              </span>
            )}
          </div>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {!coupons ? (
          <div className="flex items-center gap-2 px-5 py-8 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading coupons…
          </div>
        ) : coupons.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-400">No coupons yet. Create one to give a shop a discount.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  {["Code", "Discount", "Who", "Plans", "Used", "Expires", "Status", ""].map((h) => (
                    <th key={h} className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {coupons.map((c) => (
                  <tr key={c._id} className={c.active && !expired(c) && !usedUp(c) ? "" : "bg-slate-50/60 text-slate-400"}>
                    <td className="px-5 py-3">
                      <span className="font-mono font-bold text-slate-800">{c.code}</span>
                      {c.note && <span className="block max-w-[200px] truncate text-xs text-slate-400" title={c.note}>{c.note}</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-semibold text-slate-700">
                      {describe(c)}
                      {c.discountType === "percent" && c.value >= 100 && <span className="ml-1.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">FREE</span>}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">{c.shopName ? `Only ${c.shopName}` : "Any shop"}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {c.planCodes.length ? PLANS.filter((p) => c.planCodes.includes(p.code)).map((p) => p.label).join(", ") : "All"}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-700">
                      {c.usedCount}
                      {c.maxUses ? ` / ${c.maxUses}` : ""}
                      <span className="block text-xs text-slate-400">{c.perShopLimit} per shop</span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-slate-600">
                      {c.expiresAt ? fmtDate(c.expiresAt) : "Never"}
                      {expired(c) && <span className="block text-xs font-semibold text-red-500">Expired</span>}
                    </td>
                    <td className="px-5 py-3">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={c.active}
                        aria-label={`${c.code} active`}
                        disabled={!canEdit}
                        onClick={() => void toggle(c)}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${c.active ? "bg-sky-600" : "bg-slate-300"}`}
                      >
                        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${c.active ? "translate-x-5" : "translate-x-0.5"}`} />
                      </button>
                      {usedUp(c) && <span className="block text-xs font-semibold text-slate-500">Used up</span>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {canEdit && c.usedCount === 0 && (
                        <button type="button" onClick={() => void remove(c)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label={`Delete ${c.code}`}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
