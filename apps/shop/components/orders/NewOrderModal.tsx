"use client";

import { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, PackagePlus, Plus, RotateCcw, Search, UserPlus, X } from "lucide-react";
import { apiRequest } from "../../lib/api";
import { loadShopMessagingInfo } from "../../lib/messages";
import { useI18n } from "../../lib/i18n";
import {
  Catalog,
  Customer,
  distinctPastItems,
  EMPTY_CATALOG,
  formatOrderNo,
  normalizeCatalog,
  Order,
  orderItems,
  PastItem,
  pastItemsOf,
  PAYMENT_METHODS,
  profileWithItems,
  reorderMeasurements,
  StaffMember,
} from "../../lib/orders";
import { usePermissions } from "../../lib/permissions";
import { errorMessage, useSession } from "../../lib/session";
import { measurementValue } from "../customer/PortalBits";
import { Alert, btnPrimary, btnSecondary, Field, inputClass, Modal } from "../ui";
import { AssigneeSelect } from "./AssigneeSelect";
import { PriorityToggle } from "./OrderBits";
import { DraftItem, draftsToItems, draftsTotal, ItemsEditor, itemToDraft, newDraftItem } from "./ItemsEditor";

function defaultDeliveryDate(days = 7) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  // Local date, not UTC: toISOString gave yesterday's date before 6 am in Bangladesh.
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function isUntouchedBlank(list: DraftItem[]) {
  if (list.length !== 1) return false;
  const d = list[0];
  return (
    !d.sourceKey &&
    d.making === "" &&
    d.fabricPrice === "" &&
    d.fabricQty === "" &&
    d.fabricRate === "" &&
    d.fabric === "" &&
    d.color === "" &&
    d.styleNotes === ""
  );
}

const pastToDraft = ({ item, keys }: PastItem, catalog: Catalog, customer: Customer | null): DraftItem => ({
  ...itemToDraft({ ...item, measurements: reorderMeasurements(catalog, customer, item) }, catalog),
  sourceKey: keys[0],
});

export function NewOrderModal({
  open,
  onClose,
  onCreated,
  presetCustomer,
  reorderFrom: reorder,
  customerOrders: initialCustomerOrders,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (order: Order) => void;
  presetCustomer?: Customer | null;
  /** Opens in reorder mode: one past order with its items selected, or "all" to pick from everything ordered before. */
  reorderFrom?: Order | "all" | null;
  /** Optional already-loaded orders for `presetCustomer` to avoid an extra fetch. */
  customerOrders?: Order[];
}) {
  const reorderFrom = reorder === "all" ? null : reorder;
  const { t, money, num, date } = useI18n();
  const { token, shopId } = useSession();
  const { can, on } = usePermissions();
  const canAddCustomers = can("customers", "manage");
  const canTakePayments = can("payments", "manage");
  const canSeeAmounts = can("payments");

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [catalog, setCatalog] = useState<Catalog>(EMPTY_CATALOG);
  const [staff, setStaff] = useState<StaffMember[]>([]);

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [query, setQuery] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: "", phone: "", address: "" });

  const [items, setItems] = useState<DraftItem[]>([]);
  const [pastOrders, setPastOrders] = useState<Order[]>([]);
  // "" shows every different item from all past orders.
  const [selectedOrderId, setSelectedOrderId] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState(defaultDeliveryDate());
  const [assignedTo, setAssignedTo] = useState("");
  const [discount, setDiscount] = useState("");
  const [advance, setAdvance] = useState("");
  const [advanceMethod, setAdvanceMethod] = useState<string>("cash");
  const [notes, setNotes] = useState("");
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [saveToProfile, setSaveToProfile] = useState(true);

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Reset and load reference data each time the modal opens.
  useEffect(() => {
    if (!open || !shopId) return;
    setError("");
    setQuery("");
    setAddingCustomer(false);
    setNewCustomer({ name: "", phone: "", address: "" });
    setDeliveryDate(defaultDeliveryDate());
    setAssignedTo("");
    setDiscount("");
    setAdvance("");
    setAdvanceMethod("cash");
    setNotes("");
    setPriority("normal");
    setSaveToProfile(can("customers", "manage"));
    setPastOrders(reorderFrom ? [reorderFrom] : []);
    setSelectedOrderId(reorderFrom?._id ?? "");
    setPickerOpen(!!reorder);
    void loadShopMessagingInfo(shopId, token).then((shop) => {
      if (shop?.defaultDeliveryDays != null) setDeliveryDate(defaultDeliveryDate(shop.defaultDeliveryDays));
    });

    void (async () => {
      try {
        const [targetCustomer, catalogResult, customerResult, staffResult, pastResult] = await Promise.all([
          // Refetched: the page's copy may miss measurements saved since it loaded.
          presetCustomer
            ? apiRequest<Customer>(`/shops/${shopId}/customers/${presetCustomer._id}`, {}, token).catch(() => presetCustomer)
            : Promise.resolve(null),
          apiRequest<Catalog>(`/shops/${shopId}/catalog`, {}, token),
          presetCustomer ? Promise.resolve([]) : apiRequest<Customer[]>(`/shops/${shopId}/customers`, {}, token),
          apiRequest<StaffMember[]>(`/shops/${shopId}/staff`, {}, token).catch(() => []),
          initialCustomerOrders
            ? Promise.resolve(initialCustomerOrders)
            : presetCustomer
              ? apiRequest<Order[]>(`/shops/${shopId}/orders?customerId=${encodeURIComponent(presetCustomer._id)}`, {}, token).catch(() => [])
              : Promise.resolve([]),
        ]);
        const nextCatalog = normalizeCatalog(catalogResult);
        setCatalog(nextCatalog);
        setCustomers(customerResult);
        setStaff(staffResult);
        setPastOrders(pastResult.length ? pastResult : reorderFrom ? [reorderFrom] : []);
        selectCustomer(targetCustomer, nextCatalog, true);
      } catch (err) {
        setError(errorMessage(err, t("common.somethingWrong")));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter((c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q))
      .slice(0, 6);
  }, [customers, query]);

  async function loadPastOrdersFor(customerId: string) {
    if (!shopId) return;
    try {
      const list = await apiRequest<Order[]>(`/shops/${shopId}/orders?customerId=${encodeURIComponent(customerId)}`, {}, token);
      setPastOrders(list);
    } catch {
      setPastOrders([]);
    }
  }

  function selectCustomer(next: Customer | null, cat: Catalog = catalog, opening = false) {
    setCustomer(next);
    setShowSuggestions(false);
    setActiveIndex(-1);
    if (opening && reorder) {
      // One order starts with its items selected; "all" starts empty for the user to pick.
      setItems(reorderFrom ? pastItemsOf(reorderFrom).map((past) => pastToDraft(past, cat, next)) : []);
      return;
    }
    setItems([newDraftItem(cat, next, cat.clothTypes[0] ?? "")]);
    setPickerOpen(false);
    setSelectedOrderId("");
    if (!opening) {
      setPastOrders([]);
      if (next) void loadPastOrdersFor(next._id);
    }
  }

  const selectedOrder = pastOrders.find((o) => o._id === selectedOrderId);
  const pastItems = useMemo(
    () => (selectedOrder ? pastItemsOf(selectedOrder) : distinctPastItems(pastOrders)),
    [selectedOrder, pastOrders],
  );
  const isPicked = (past: PastItem) => items.some((d) => d.sourceKey && past.keys.includes(d.sourceKey));

  function addPastItems(list: PastItem[]) {
    const drafts = list.filter((past) => !isPicked(past)).map((past) => pastToDraft(past, catalog, customer));
    if (drafts.length) setItems(isUntouchedBlank(items) ? drafts : [...items, ...drafts]);
  }

  function removePastItems(list: PastItem[]) {
    const keys = new Set(list.flatMap((past) => past.keys));
    setItems(items.filter((d) => !d.sourceKey || !keys.has(d.sourceKey)));
  }

  function addNewClothType(clothType: string) {
    const draft = newDraftItem(catalog, customer, clothType);
    setItems(isUntouchedBlank(items) ? [draft] : [...items, draft]);
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setShowSuggestions(true);
      setActiveIndex((i) => (i + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      selectCustomer(suggestions[activeIndex]);
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  }

  async function createCustomer() {
    setError("");
    if (!newCustomer.name.trim() || !newCustomer.phone.trim()) {
      setError(t("orderForm.errCustomer"));
      return;
    }
    try {
      const created = await apiRequest<Customer>(
        `/shops/${shopId}/customers`,
        {
          method: "POST",
          body: JSON.stringify({
            name: newCustomer.name.trim(),
            phone: newCustomer.phone.trim(),
            address: newCustomer.address.trim(),
          }),
        },
        token,
      );
      setCustomers((prev) => [created, ...prev]);
      setAddingCustomer(false);
      setNewCustomer({ name: "", phone: "", address: "" });
      selectCustomer(created);
    } catch (err) {
      setError(errorMessage(err, t("common.somethingWrong")));
    }
  }

  const subtotal = draftsTotal(items);
  const discountValue = Number(discount) || 0;
  const payableAmount = Math.max(subtotal - discountValue, 0);
  const advanceValue = Number(advance) || 0;
  const dueValue = Math.max(payableAmount - advanceValue, 0);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!customer) {
      setError(t("orderForm.errCustomer"));
      return;
    }
    const parsed = draftsToItems(items);
    if (typeof parsed === "string") {
      setError(t(parsed));
      return;
    }

    setSubmitting(true);
    try {
      const order = await apiRequest<Order>(
        `/shops/${shopId}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            customerId: customer._id,
            clothType: parsed[0].clothType,
            orderItems: parsed,
            amount: subtotal,
            discount: discountValue,
            advance: canTakePayments ? advanceValue : 0,
            advanceMethod,
            deliveryDate: deliveryDate || undefined,
            assignedTo: assignedTo || undefined,
            priority,
            notes: notes.trim() || undefined,
            status: "confirmed",
          }),
        },
        token,
      );

      if (saveToProfile) {
        const byType = profileWithItems(catalog, customer, parsed.map((item) => ({ item })));
        if (byType) {
          await apiRequest(
            `/shops/${shopId}/customers/${customer._id}`,
            { method: "PATCH", body: JSON.stringify({ measurementsByType: byType }) },
            token,
          ).catch(() => undefined);
        }
      }

      onCreated(order);
    } catch (err) {
      setError(errorMessage(err, t("common.somethingWrong")));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={reorderFrom ? `${t("reorder.title")} · ${formatOrderNo(reorderFrom)}` : t(reorder ? "reorder.title" : "orderForm.title")}
      icon={reorder ? RotateCcw : PackagePlus}
      size="xl"
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" form="new-order-form" className={btnPrimary} disabled={submitting}>
            <PackagePlus className="h-4 w-4" />
            {submitting ? t("orderForm.creating") : t("orderForm.create")}
          </button>
        </>
      }
    >
      <form id="new-order-form" onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-5">
          {/* Customer */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/50">{t("orderForm.customer")}</h3>
            {customer ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-teal/25 bg-teal/5 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal text-sm font-bold text-white">
                    {customer.name[0]?.toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{customer.name}</p>
                    <p className="text-xs text-ink/55">{customer.phone}</p>
                    {customer.address && <p className="truncate text-xs text-ink/45">{customer.address}</p>}
                  </div>
                </div>
                {!presetCustomer && !reorderFrom && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomer(null);
                      setPastOrders([]);
                      setPickerOpen(false);
                      setQuery("");
                    }}
                    className="text-xs font-semibold text-teal hover:underline"
                  >
                    {t("orderForm.change")}
                  </button>
                )}
              </div>
            ) : addingCustomer ? (
              <div className="space-y-3 rounded-xl border border-ink/10 bg-paper/60 p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-ink">{t("orderForm.newCustomerTitle")}</p>
                  <button
                    type="button"
                    onClick={() => setAddingCustomer(false)}
                    className="text-ink/40 hover:text-ink"
                    aria-label={t("common.cancel")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input
                    className={inputClass}
                    placeholder={t("common.name")}
                    value={newCustomer.name}
                    onChange={(e) => setNewCustomer((p) => ({ ...p, name: e.target.value }))}
                  />
                  <input
                    className={inputClass}
                    placeholder="01XXXXXXXXX"
                    inputMode="tel"
                    value={newCustomer.phone}
                    onChange={(e) => setNewCustomer((p) => ({ ...p, phone: e.target.value }))}
                  />
                  <button type="button" onClick={() => void createCustomer()} className={btnPrimary}>
                    <Check className="h-4 w-4" />
                    {t("common.add")}
                  </button>
                  <input
                    className={`${inputClass} sm:col-span-3`}
                    placeholder={`${t("common.address")} (${t("common.optional")})`}
                    value={newCustomer.address}
                    onChange={(e) => setNewCustomer((p) => ({ ...p, address: e.target.value }))}
                  />
                </div>
              </div>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-[22px] h-4 w-4 -translate-y-1/2 text-ink/35" />
                <input
                  className={`${inputClass} pl-9`}
                  placeholder={t("orderForm.customerSearch")}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowSuggestions(true);
                    setActiveIndex(-1);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                  onKeyDown={onSearchKeyDown}
                  autoComplete="off"
                  role="combobox"
                  aria-expanded={showSuggestions}
                />
                {showSuggestions && (
                  <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-ink/10 bg-white shadow-lg">
                    {suggestions.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-ink/50">{t("orderForm.noCustomer")}</p>
                    ) : (
                      suggestions.map((c, idx) => (
                        <button
                          key={c._id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectCustomer(c);
                          }}
                          className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm ${
                            idx === activeIndex ? "bg-teal/10 text-teal" : "text-ink hover:bg-ink/5"
                          }`}
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-ink/[0.07] text-xs font-bold text-ink/55">
                            {c.name[0]?.toUpperCase()}
                          </span>
                          <span className="flex-1 truncate font-medium">{c.name}</span>
                          <span className="text-ink/45">{c.phone}</span>
                        </button>
                      ))
                    )}
                    {canAddCustomers && (
                    <button
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setAddingCustomer(true);
                        const looksLikePhone = /^[0-9+\s-]+$/.test(query.trim());
                        setNewCustomer({
                          name: looksLikePhone ? "" : query.trim(),
                          phone: looksLikePhone ? query.trim() : "",
                          address: "",
                        });
                      }}
                      className="flex w-full items-center gap-2 border-t border-ink/10 px-4 py-2.5 text-left text-sm font-semibold text-teal hover:bg-teal/5"
                    >
                      <UserPlus className="h-4 w-4" />
                      {t("orderForm.newCustomer")}
                    </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Items */}
          {customer && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/50">{t("orderForm.items")}</h3>
                {pastOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPickerOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-teal/30 bg-teal/[0.06] px-3 py-1 text-xs font-semibold text-teal transition hover:bg-teal/10"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {pickerOpen ? t("reorder.hidePast") : t("reorder.loadPast")}
                    <ChevronDown className={`h-3.5 w-3.5 transition ${pickerOpen ? "rotate-180" : ""}`} />
                  </button>
                )}
              </div>

              {/* Past items to pick from + quick add new item */}
              {pickerOpen && pastItems.length > 0 && (
                <div className="space-y-3 rounded-xl border border-teal/25 bg-teal/[0.03] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-ink">{t("reorder.pickTitle")}</p>
                      <p className="text-xs text-ink/55">{t("reorder.pickHint")}</p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => addPastItems(pastItems)}
                        className="font-semibold text-teal hover:underline"
                      >
                        {t("reorder.selectAll")}
                      </button>
                      <span className="text-ink/25">·</span>
                      <button
                        type="button"
                        onClick={() => removePastItems(pastItems)}
                        className="font-semibold text-ink/55 hover:text-coral"
                      >
                        {t("reorder.clear")}
                      </button>
                    </div>
                  </div>

                  {pastOrders.length > 1 && (
                    <label className="flex items-center gap-2 text-xs text-ink/60">
                      <span className="shrink-0 font-medium">{t("reorder.from")}:</span>
                      <select
                        className={`${inputClass} py-1.5 text-xs`}
                        value={selectedOrder?._id ?? ""}
                        onChange={(e) => setSelectedOrderId(e.target.value)}
                      >
                        <option value="">{t("reorder.all")}</option>
                        {pastOrders.map((o) => (
                          <option key={o._id} value={o._id}>
                            {formatOrderNo(o)} · {date(o.createdAt)} · {orderItems(o).map((i) => i.clothType).join(", ")}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <div className="grid max-h-80 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
                    {pastItems.map((past) => {
                      const { item: pastItem, order: pastOrder } = past;
                      const checked = isPicked(past);
                      const measured = Object.entries(reorderMeasurements(catalog, customer, pastItem))
                        .map(([label, value]) => `${label} ${measurementValue(value, t)}`)
                        .join(", ");
                      const detailParts = [
                        pastItem.fabric,
                        pastItem.color,
                        pastItem.styleNotes,
                      ].filter(Boolean);
                      return (
                        <button
                          key={past.keys[0]}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          onClick={() => (checked ? removePastItems([past]) : addPastItems([past]))}
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                            checked
                              ? "border-teal bg-white shadow-sm ring-1 ring-teal/30"
                              : "border-ink/10 bg-white/70 hover:border-teal/40"
                          }`}
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                              checked ? "border-teal bg-teal text-white" : "border-ink/25 bg-white"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline justify-between gap-2">
                              <span className="truncate text-sm font-semibold text-ink">
                                {pastItem.clothType}
                                {pastItem.quantity > 1 && (
                                  <span className="ml-1 font-normal text-ink/55">× {num(pastItem.quantity)}</span>
                                )}
                              </span>
                              {canSeeAmounts && (
                                <span className="shrink-0 text-xs font-semibold text-ink/70">
                                  {money(pastItem.price * (pastItem.quantity || 1))}
                                </span>
                              )}
                            </span>
                            {detailParts.length > 0 && (
                              <span className="mt-0.5 block truncate text-xs text-ink/50">{detailParts.join(" · ")}</span>
                            )}
                            {measured && <span className="mt-0.5 line-clamp-2 text-xs text-ink/50">{measured}</span>}
                            {!selectedOrder && (
                              <span className="mt-0.5 block truncate text-[11px] text-ink/40">
                                {formatOrderNo(pastOrder)} · {date(pastOrder.createdAt)}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {catalog.clothTypes.length > 0 && (
                    <div className="border-t border-teal/15 pt-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink/50">
                        {t("reorder.addNew")}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {catalog.clothTypes.map((type) => (
                          <button
                            key={type}
                            type="button"
                            onClick={() => addNewClothType(type)}
                            className="inline-flex items-center gap-1 rounded-full border border-dashed border-teal/45 bg-white px-2.5 py-1 text-xs font-medium text-teal transition hover:border-teal hover:bg-teal/5"
                          >
                            <Plus className="h-3 w-3" />
                            {type}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <ItemsEditor
                items={items}
                onChange={setItems}
                catalog={catalog}
                customer={customer}
                allowEmpty={pickerOpen}
                onCatalogChange={setCatalog}
              />
              {/* Off: always saved, the box's default. */}
              {canAddCustomers && on("orderSaveToProfile") && (
              <label className="flex items-center gap-2 pt-1 text-sm text-ink/70">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={saveToProfile}
                  onChange={(e) => setSaveToProfile(e.target.checked)}
                />
                {t("orderForm.saveToProfile")}
              </label>
              )}
            </section>
          )}
        </div>

        {/* Side panel: delivery, payment, totals */}
        <aside className="space-y-4">
          {/* Switched-off fields keep their defaults: normal priority, default delivery date, no tailor, no notes. */}
          {(on("orderPriority") || on("orderDeliveryDate") || (on("orderAssignTailor") && staff.length > 0) || on("orderNotes")) && (
          <div className="space-y-3 rounded-xl border border-ink/10 bg-paper/50 p-4">
            {on("orderPriority") && (
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-ink/60">{t("order.priority")}</span>
              <PriorityToggle value={priority} onChange={setPriority} />
            </div>
            )}
            {on("orderDeliveryDate") && (
            <Field label={t("orderForm.deliveryDate")}>
              <input
                type="date"
                className={inputClass}
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
            </Field>
            )}
            {on("orderAssignTailor") && staff.length > 0 && (
              <Field label={t("orderForm.assignTailor")}>
                <AssigneeSelect staff={staff} value={assignedTo} onChange={setAssignedTo} />
              </Field>
            )}
            {on("orderNotes") && (
            <Field label={t("common.notes")}>
              <textarea
                className={`${inputClass} resize-none`}
                rows={3}
                placeholder={t("orderForm.notesPlaceholder")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            )}
          </div>
          )}

          <div className="space-y-3 rounded-xl border border-ink/10 bg-paper/50 p-4">
            {on("orderDiscount") && (
            <Field label={t("orderForm.discount")}>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                className={inputClass}
                placeholder="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </Field>
            )}
            {canTakePayments && on("orderAdvance") && (
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Field label={t("orderForm.advance")}>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  className={inputClass}
                  placeholder="0"
                  value={advance}
                  onChange={(e) => setAdvance(e.target.value)}
                />
              </Field>
              <Field label={t("orderForm.method")}>
                <select
                  className={`${inputClass} w-[110px]`}
                  value={advanceMethod}
                  onChange={(e) => setAdvanceMethod(e.target.value)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {t(`method.${m}` as Parameters<typeof t>[0])}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            )}

            <dl className={`space-y-1.5 text-sm ${on("orderDiscount") || (canTakePayments && on("orderAdvance")) ? "border-t border-ink/10 pt-3" : ""}`}>
              <div className="flex justify-between text-ink/60">
                <dt>
                  {t("orderForm.subtotal")} · {num(items.length)}
                </dt>
                <dd>{money(subtotal)}</dd>
              </div>
              {discountValue > 0 && (
                <div className="flex justify-between text-ink/60">
                  <dt>{t("orderForm.discount").replace(" (৳)", "")}</dt>
                  <dd>−{money(discountValue)}</dd>
                </div>
              )}
              <div className="flex justify-between font-semibold text-ink">
                <dt>{t("orderForm.payable")}</dt>
                <dd>{money(payableAmount)}</dd>
              </div>
              {advanceValue > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <dt>{t("orderForm.advance").replace(" (৳)", "")}</dt>
                  <dd>−{money(advanceValue)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-ink/10 pt-2 text-base font-bold">
                <dt className="text-ink">{t("orderForm.due")}</dt>
                <dd className={dueValue > 0 ? "text-coral" : "text-emerald-700"}>{money(dueValue)}</dd>
              </div>
            </dl>
          </div>

          {error && <Alert>{error}</Alert>}
        </aside>
      </form>
    </Modal>
  );
}
