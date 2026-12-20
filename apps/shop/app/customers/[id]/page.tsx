"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ClipboardList, MapPin, Pencil, Phone, Plus, RotateCcw, Ruler, Save, Trash2, Users } from "lucide-react";
import { CustomerAppCard } from "../../../components/CustomerAppCard";
import { DeleteCustomerDialog } from "../../../components/DeleteCustomerDialog";
import { CustomerFormModal } from "../../../components/CustomerFormModal";
import { NewOrderModal } from "../../../components/orders/NewOrderModal";
import { MeasurementInput } from "../../../components/orders/MeasurementField";
import { useToast } from "../../../components/Toast";
import {
  btnDanger,
  btnIcon,
  btnPrimary,
  btnSecondary,
  cardClass,
  EmptyState,
  inputClass,
  Skeleton,
  StatusBadge,
} from "../../../components/ui";
import { apiRequest } from "../../../lib/api";
import { useI18n } from "../../../lib/i18n";
import {
  Customer,
  dueAmount,
  formatOrderNo,
  Catalog,
  EMPTY_CATALOG,
  labelsForType,
  isBooleanLabel,
  Measurements,
  measurementRows,
  normalizeCatalog,
  Order,
  orderItems,
  payable,
  rowsToMeasurements,
  savedForType,
} from "../../../lib/orders";
import { usePermissions } from "../../../lib/permissions";
import { errorMessage, useSession } from "../../../lib/session";

export default function CustomerProfilePage() {
  const params = useParams<{ id: string }>();
  const customerId = params?.id ?? "";
  const router = useRouter();
  const toast = useToast();
  const { t, money, num, date } = useI18n();
  const { token, shopId } = useSession();
  const { can, on } = usePermissions();
  const canManage = can("customers", "manage");
  const canCreateOrders = can("orders", "manage");
  const canSeeOrders = can("orders");
  const canSeeAmounts = can("payments");

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [catalog, setCatalog] = useState<Catalog>(EMPTY_CATALOG);
  // Editable measurement rows for each garment; one garment is shown at a time.
  const [rowsByType, setRowsByType] = useState<Record<string, Row[]>>({});
  const [activeType, setActiveType] = useState("");
  const [baseline, setBaseline] = useState("");
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [savingMeasurements, setSavingMeasurements] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [reorderOrder, setReorderOrder] = useState<Order | "all" | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [customerResult, orderResult, catalog] = await Promise.all([
          apiRequest<Customer>(`/shops/${shopId}/customers/${customerId}`, {}, token),
          apiRequest<Order[]>(`/shops/${shopId}/orders?customerId=${encodeURIComponent(customerId)}`, {}, token).catch(() => []),
          apiRequest<Partial<Catalog>>(`/shops/${shopId}/catalog`, {}, token),
        ]);
        setCustomer(customerResult);
        setOrders(orderResult);
        const cat = normalizeCatalog(catalog);
        const initial = buildRows(cat, customerResult);
        setCatalog(cat);
        setRowsByType(initial);
        setBaseline(JSON.stringify(rowsToByType(initial)));
        setActiveType(
          cat.clothTypes.find((type) => Object.keys(customerResult.measurementsByType?.[type] ?? {}).length > 0) ??
            cat.clothTypes[0] ??
            "",
        );
      } catch {
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId]);

  const totals = useMemo(
    () => ({
      billed: orders.filter((o) => o.status !== "cancelled").reduce((sum, o) => sum + payable(o), 0),
      due: orders.reduce((sum, o) => sum + dueAmount(o), 0),
    }),
    [orders],
  );

  const rows = rowsByType[activeType] ?? [];
  const labels = labelsForType(catalog, activeType);
  const setRows = (update: (rows: Row[]) => Row[]) =>
    setRowsByType((prev) => ({ ...prev, [activeType]: update(prev[activeType] ?? []) }));
  const measurementsDirty = JSON.stringify(rowsToByType(rowsByType)) !== baseline;

  async function saveMeasurements() {
    if (!customer) return;
    setSavingMeasurements(true);
    try {
      // Garments outside the current catalog keep their saved values untouched.
      const edited = rowsToByType(rowsByType);
      const measurementsByType: Record<string, Measurements> = { ...(customer.measurementsByType ?? {}) };
      for (const type of catalog.clothTypes) {
        if (edited[type]) measurementsByType[type] = edited[type];
        else delete measurementsByType[type];
      }
      const updated = await apiRequest<Customer>(
        `/shops/${shopId}/customers/${customer._id}`,
        { method: "PATCH", body: JSON.stringify({ measurementsByType }) },
        token,
      );
      setCustomer(updated);
      setBaseline(JSON.stringify(edited));
      toast(t("customer.measurementsSaved"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSavingMeasurements(false);
    }
  }

  const backLink = (
    <Link href="/customers" className="mb-2 inline-flex items-center gap-1.5 text-sm font-medium text-ink/55 hover:text-teal">
      <ArrowLeft className="h-4 w-4" />
      {t("nav.customers")}
    </Link>
  );

  if (loading) {
    return (
      <section className="space-y-5">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
        <Skeleton className="h-64" />
      </section>
    );
  }

  if (notFound || !customer) {
    return (
      <section>
        {backLink}
        <EmptyState icon={Users} title={t("customer.notFound")} />
      </section>
    );
  }

  const stats = [
    { label: t("customer.totalOrders"), value: num(orders.length), tone: "text-ink" },
    ...(canSeeAmounts
      ? [
          { label: t("customer.totalSpent"), value: money(totals.billed), tone: "text-ink" },
          { label: t("customer.outstanding"), value: money(totals.due), tone: totals.due > 0 ? "text-coral" : "text-emerald-700" },
        ]
      : []),
  ];

  return (
    <section className="space-y-5">
      {/* Header */}
      <div>
        {backLink}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal text-xl font-bold text-white">
              {customer.name[0]?.toUpperCase()}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-bold text-ink sm:text-3xl">{customer.name}</h1>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink/60">
                <span className="flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" />
                  {customer.phone}
                </span>
                {customer.address && (
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {customer.address}
                  </span>
                )}
                {customer.createdAt && <span>{t("customer.since", { date: date(customer.createdAt) })}</span>}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`tel:${customer.phone}`} className={btnSecondary}>
              <Phone className="h-4 w-4" />
              {t("customer.call")}
            </a>
            {canManage && (
              <button type="button" className={btnSecondary} onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                {t("common.edit")}
              </button>
            )}
            {canManage && (
              <button type="button" className={btnDanger} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" />
                {t("common.delete")}
              </button>
            )}
            {canCreateOrders && orders.length > 0 && (
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  setReorderOrder("all");
                  setNewOrderOpen(true);
                }}
              >
                <RotateCcw className="h-4 w-4" />
                {t("reorder.button")}
              </button>
            )}
            {canCreateOrders && (
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  setReorderOrder(null);
                  setNewOrderOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                {t("orders.new")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className={`grid gap-3 ${stats.length === 3 ? "grid-cols-3" : "grid-cols-1 sm:w-1/3"}`}>
        {stats.map((s) => (
          <div key={s.label} className={`${cardClass} px-4 py-3.5`}>
            <p className="text-xs font-medium text-ink/50">{s.label}</p>
            <p className={`mt-1 text-lg font-bold sm:text-2xl ${s.tone}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {on("customerApp") && <CustomerAppCard customer={customer} shopId={shopId} token={token} canManage={canManage} onChange={setCustomer} />}

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        {/* Order history */}
        {canSeeOrders && (
        <div className={`${cardClass} overflow-hidden`}>
          <div className="border-b border-ink/10 px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-semibold text-ink">
              <ClipboardList className="h-4 w-4 text-teal" />
              {t("customer.orderHistory")}
            </h2>
          </div>
          {orders.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={t("customer.noOrders")}
              action={
                canCreateOrders ? (
                  <button
                    type="button"
                    className={btnPrimary}
                    onClick={() => {
                      setReorderOrder(null);
                      setNewOrderOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    {t("customer.newOrder", { name: customer.name })}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <ul className="divide-y divide-ink/[0.06]">
              {orders.map((order) => {
                const due = dueAmount(order);
                return (
                  <li key={order._id} className="flex items-center gap-2 transition-colors hover:bg-teal/[0.03]">
                    <Link href={`/orders/${order._id}`} className="flex min-w-0 flex-1 items-center gap-4 px-5 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-ink">{formatOrderNo(order)}</span>
                          <span className="text-xs text-ink/45">{date(order.createdAt)}</span>
                        </p>
                        <p className="truncate text-sm text-ink/60">{orderItems(order).map((i) => i.clothType).join(", ")}</p>
                      </div>
                      {canSeeAmounts && (
                        <div className="text-right text-sm">
                          <p className="font-medium text-ink">{money(payable(order))}</p>
                          {due > 0 && <p className="text-xs font-semibold text-coral">{t("orders.col.due")} {money(due)}</p>}
                        </div>
                      )}
                      <StatusBadge status={order.status} />
                    </Link>
                    {canCreateOrders && (
                      <button
                        type="button"
                        onClick={() => {
                          setReorderOrder(order);
                          setNewOrderOpen(true);
                        }}
                        title={`${t("reorder.button")}: ${formatOrderNo(order)}`}
                        aria-label={`${t("reorder.button")}: ${formatOrderNo(order)}`}
                        className="mr-3 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-ink/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-teal transition hover:border-teal/40 hover:bg-teal/5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{t("reorder.button")}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        )}

        {/* Measurements */}
        <div className={`${cardClass} h-fit p-5`}>
          <h2 className="flex items-center gap-2 font-semibold text-ink">
            <Ruler className="h-4 w-4 text-teal" />
            {t("customer.measurements")}
          </h2>
          <p className="mt-0.5 text-xs text-ink/50">{t("customer.measurementsSub")}</p>
          {catalog.clothTypes.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5" role="tablist" aria-label={t("customer.garment")}>
              {catalog.clothTypes.map((type) => {
                const hasValues = (rowsByType[type] ?? []).some((r) => r.value.trim() !== "");
                const active = type === activeType;
                return (
                  <button
                    key={type}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveType(type)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                      active ? "bg-ink text-white" : "bg-white text-ink/65 ring-1 ring-inset ring-ink/15 hover:text-ink"
                    }`}
                  >
                    {type}
                    {hasValues && <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-300" : "bg-emerald-500"}`} />}
                  </button>
                );
              })}
            </div>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {rows.map((row, index) => {
              const fixed = labels.includes(row.label);
              return (
                <div key={index}>
                  {fixed ? (
                    <span className="mb-1 block truncate text-xs font-medium text-ink/55">{row.label}</span>
                  ) : (
                    <input
                      className="mb-1 w-full border-0 border-b border-dashed border-ink/20 bg-transparent p-0 text-xs font-medium text-ink/55 focus:ring-0"
                      placeholder={t("orderForm.measurementLabel")}
                      disabled={!canManage}
                      value={row.label}
                      onChange={(e) => setRows((r) => r.map((x, i) => (i === index ? { ...x, label: e.target.value } : x)))}
                    />
                  )}
                  <div className="flex gap-1">
                    <MeasurementInput
                      boolean={fixed && isBooleanLabel(catalog, row.label)}
                      disabled={!canManage}
                      label={row.label || t("orderForm.measurementValue")}
                      value={row.value}
                      onChange={(value) => setRows((r) => r.map((x, i) => (i === index ? { ...x, value } : x)))}
                    />
                    {!fixed && canManage && (
                      <button
                        type="button"
                        className={`${btnIcon} h-auto w-8 hover:text-coral`}
                        aria-label={t("common.remove")}
                        onClick={() => setRows((r) => r.filter((_, i) => i !== index))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {canManage && (
          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              className="inline-flex items-center gap-1 text-sm font-medium text-teal hover:underline"
              onClick={() => setRows((r) => [...r, { label: "", value: "" }])}
            >
              <Plus className="h-3.5 w-3.5" />
              {t("orderForm.addMeasurement")}
            </button>
            <button
              type="button"
              className={btnPrimary}
              disabled={!measurementsDirty || savingMeasurements}
              onClick={() => void saveMeasurements()}
            >
              <Save className="h-4 w-4" />
              {t("common.save")}
            </button>
          </div>
          )}
        </div>
      </div>

      <CustomerFormModal
        open={editOpen}
        customer={customer}
        onClose={() => setEditOpen(false)}
        onSaved={(saved) => {
          setEditOpen(false);
          setCustomer((c) => (c ? { ...c, ...saved } : saved));
          toast(t("customers.updated"));
        }}
      />

      <NewOrderModal
        open={newOrderOpen}
        presetCustomer={customer}
        reorderFrom={reorderOrder}
        customerOrders={orders}
        onClose={() => {
          setNewOrderOpen(false);
          setReorderOrder(null);
        }}
        onCreated={(order) => {
          setNewOrderOpen(false);
          setReorderOrder(null);
          toast(t("orderForm.created", { no: formatOrderNo(order) }));
          router.push(`/orders/${order._id}`);
        }}
      />
      {deleteOpen && (
        <DeleteCustomerDialog customer={customer} onClose={() => setDeleteOpen(false)} onDeleted={() => router.push("/customers")} />
      )}
    </section>
  );
}

type Row = { label: string; value: string };

/** Editor rows per garment, pre-filled from what the customer has saved for it. */
function buildRows(catalog: Catalog, customer: Customer): Record<string, Row[]> {
  return Object.fromEntries(
    catalog.clothTypes.map((type) => [
      type,
      measurementRows(labelsForType(catalog, type), savedForType(catalog, customer, type)),
    ]),
  );
}

/** Garments with at least one value, as the API's measurementsByType shape. */
function rowsToByType(rowsByType: Record<string, Row[]>): Record<string, Measurements> {
  const result: Record<string, Measurements> = {};
  for (const [type, rows] of Object.entries(rowsByType)) {
    const values = rowsToMeasurements(rows);
    if (Object.keys(values).length > 0) result[type] = values;
  }
  return result;
}
