"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { Customer, dueAmount, OPEN_STATUSES, Order } from "../lib/orders";
import { usePermissions } from "../lib/permissions";
import { errorMessage, useSession } from "../lib/session";
import { useToast } from "./Toast";
import { Alert, btnSecondary, Modal, Skeleton } from "./ui";

/**
 * Confirms deleting a customer, showing what they still have open, and lets the
 * shop choose whether their orders stay (without a name) or go too.
 */
export function DeleteCustomerDialog({
  customer,
  onClose,
  onDeleted,
}: {
  customer: Customer | null;
  onClose: () => void;
  onDeleted: (customer: Customer) => void;
}) {
  const { t, money, num } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const { can } = usePermissions();
  const canSeeOrders = can("orders");
  const canDeleteOrders = can("orders", "manage");
  const canSeeAmounts = can("payments");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [withOrders, setWithOrders] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!customer) return;
    setWithOrders(false);
    setError("");
    setOrders(canSeeOrders ? null : []);
    if (canSeeOrders) {
      apiRequest<Order[]>(`/shops/${shopId}/orders?customerId=${encodeURIComponent(customer._id)}`, {}, token)
        .then(setOrders)
        .catch(() => setOrders([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer?._id]);

  if (!customer) return null;
  const open = orders?.filter((o) => OPEN_STATUSES.includes(o.status)).length ?? 0;
  const due = orders?.reduce((sum, o) => sum + dueAmount(o), 0) ?? 0;
  const count = orders?.length ?? 0;

  async function confirm() {
    if (!customer) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ deletedOrders: number }>(
        `/shops/${shopId}/customers/${customer._id}${withOrders ? "?withOrders=true" : ""}`,
        { method: "DELETE" },
        token,
      );
      toast(result.deletedOrders > 0 ? t("cust.del.doneWithOrders", { n: result.deletedOrders }) : t("customers.deleted"));
      onDeleted(customer);
      onClose();
    } catch (err) {
      setError(errorMessage(err, t("common.somethingWrong")));
    } finally {
      setBusy(false);
    }
  }

  const option = (value: boolean, title: string, hint: string, danger = false) => (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition ${
        withOrders === value ? (danger ? "border-coral bg-coral/[0.05]" : "border-teal bg-teal/[0.05]") : "border-ink/10 hover:border-ink/20"
      }`}
    >
      <input type="radio" name="delete-orders" className="mt-1 accent-current" checked={withOrders === value} onChange={() => setWithOrders(value)} />
      <span>
        <span className={`block text-sm font-semibold ${danger ? "text-coral" : "text-ink"}`}>{title}</span>
        <span className="mt-0.5 block text-xs text-ink/55">{hint}</span>
      </span>
    </label>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={t("cust.del.title")}
      icon={Trash2}
      size="sm"
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            disabled={busy || orders === null}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#b84d37] disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            {withOrders ? t("cust.del.confirmWithOrders", { n: count }) : t("cust.del.confirm")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink/75">{t("cust.del.body", { name: customer.name })}</p>

        {orders === null ? (
          <Skeleton className="h-16 w-full" />
        ) : count > 0 ? (
          <>
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {t("cust.del.orders", { n: num(count), open: num(open) })}
                {canSeeAmounts && due > 0 && <span className="font-semibold"> · {t("cust.del.due", { amount: money(due) })}</span>}
              </span>
            </div>
            <div className="space-y-2">
              {option(false, t("cust.del.keep"), t("cust.del.keepHint"))}
              {canDeleteOrders && option(true, t("cust.del.withOrders", { n: num(count) }), t("cust.del.withOrdersHint"), true)}
            </div>
          </>
        ) : (
          canSeeOrders && <p className="text-sm text-ink/55">{t("cust.del.noOrders")}</p>
        )}

        {error && <Alert>{error}</Alert>}
      </div>
    </Modal>
  );
}
