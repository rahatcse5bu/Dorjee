"use client";

import { useState } from "react";
import { AlertCircle, DatabaseBackup, Loader2 } from "lucide-react";
import { apiRequest } from "../lib/api";
import { getAdminToken } from "../lib/auth";

/** Turns backup download and restore on or off for one shop. Off for every shop by default. */
export default function ShopBackupCard({
  shopId,
  enabled,
  canEdit,
  onSaved,
}: {
  shopId: string;
  enabled: boolean;
  canEdit: boolean;
  onSaved: (enabled: boolean) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function toggle() {
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<{ backupEnabled: boolean }>(
        `/admin/shops/${shopId}/backup`,
        { method: "PUT", body: JSON.stringify({ enabled: !enabled }) },
        getAdminToken() ?? undefined,
      );
      onSaved(result.backupEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-start gap-3">
          <DatabaseBackup className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" />
          <div>
            <p className="text-sm font-semibold text-slate-800">Backup export &amp; import</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {enabled
                ? "The shop owner can download all shop data and restore it from a backup file."
                : "Off. The shop doesn't see the Backup page and the API refuses download and restore."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {saving && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
          <span className={`text-xs font-semibold ${enabled ? "text-emerald-700" : "text-slate-400"}`}>{enabled ? "On" : "Off"}</span>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Allow backup export and import"
            disabled={!canEdit || saving}
            onClick={() => void toggle()}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              enabled ? "bg-emerald-500" : "bg-slate-300"
            }`}
          >
            <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${enabled ? "translate-x-5" : "translate-x-0.5"}`} />
          </button>
        </div>
      </div>
      {error && (
        <p className="flex items-center gap-1.5 border-t border-slate-100 px-5 py-2.5 text-sm text-red-600">
          <AlertCircle className="w-4 h-4" /> {error}
        </p>
      )}
    </div>
  );
}
