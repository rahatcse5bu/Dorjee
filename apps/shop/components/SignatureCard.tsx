"use client";

import { PointerEvent, useEffect, useState } from "react";
import { Eraser, PenLine, Save, Trash2, Undo2 } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useI18n } from "../lib/i18n";
import { errorMessage, useSession } from "../lib/session";
import { MAX_SIGNATURE, PAD, Point, toPath } from "../lib/signature";
import { Signature } from "./orders/Signature";
import { useToast } from "./Toast";
import { btnPrimary, btnSecondary, cardClass } from "./ui";

/** The owner draws a signature once; it prints on every customer copy. */
export function SignatureCard({ canEdit }: { canEdit: boolean }) {
  const { t } = useI18n();
  const toast = useToast();
  const { token, shopId } = useSession();
  const [saved, setSaved] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void apiRequest<{ signature?: string }>(`/shops/${shopId}`, {}, token)
      .then((shop) => setSaved(shop.signature ?? ""))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const path = toPath(strokes);

  function pointAt(e: PointerEvent<SVGSVGElement>): Point {
    const box = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * PAD.width, ((e.clientY - box.top) / box.height) * PAD.height];
  }

  function start(e: PointerEvent<SVGSVGElement>) {
    // One finger or the left button only, so a resting palm doesn't draw.
    if (!e.isPrimary || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const point = pointAt(e);
    setStrokes((prev) => [...prev, [point]]);
  }

  function move(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const point = pointAt(e);
    setStrokes((prev) => {
      const stroke = prev[prev.length - 1];
      const last = stroke?.[stroke.length - 1];
      // Skip points too close to matter, and stop before the size the API refuses.
      if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) < 2 || toPath(prev).length > MAX_SIGNATURE - 20) return prev;
      return [...prev.slice(0, -1), [...stroke, point]];
    });
  }

  function stopDrawing() {
    setDrawing(false);
    setStrokes([]);
  }

  async function save(signature: string) {
    setSaving(true);
    try {
      await apiRequest(`/shops/${shopId}`, { method: "PATCH", body: JSON.stringify({ signature }) }, token);
      setSaved(signature);
      stopDrawing();
      toast(t(signature ? "signature.saved" : "signature.removed"));
    } catch (err) {
      toast(errorMessage(err, t("common.somethingWrong")), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`${cardClass} space-y-4 p-5 sm:p-6`}>
      <div className="flex items-center gap-2.5 border-b border-ink/10 pb-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal/10 text-teal">
          <PenLine className="h-4 w-4" />
        </div>
        <div>
          <p className="font-semibold text-ink">{t("signature.title")}</p>
          <p className="text-xs text-ink/55">{t("signature.sub")}</p>
        </div>
      </div>

      {drawing ? (
        <>
          <svg
            viewBox={`0 0 ${PAD.width} ${PAD.height}`}
            onPointerDown={start}
            onPointerMove={move}
            role="img"
            aria-label={t("signature.pad")}
            // touch-none: drawing must not scroll the page.
            className="aspect-[3/1] w-full max-w-xl cursor-crosshair touch-none select-none rounded-xl border-2 border-dashed border-teal/40 bg-white text-ink"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {strokes.length === 0 && (
              <text x={PAD.width / 2} y={PAD.height / 2} textAnchor="middle" dominantBaseline="middle" stroke="none" fill="currentColor" opacity={0.35} fontSize={22}>
                {t("signature.pad")}
              </text>
            )}
            <path d={path} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={!path || saving} onClick={() => void save(path)}>
              <Save className="h-4 w-4" />
              {t("signature.save")}
            </button>
            <button type="button" className={btnSecondary} disabled={!path || saving} onClick={() => setStrokes((prev) => prev.slice(0, -1))}>
              <Undo2 className="h-4 w-4" />
              {t("signature.undo")}
            </button>
            <button type="button" className={btnSecondary} disabled={!path || saving} onClick={() => setStrokes([])}>
              <Eraser className="h-4 w-4" />
              {t("signature.clear")}
            </button>
            <button type="button" className={btnSecondary} disabled={saving} onClick={stopDrawing}>
              {t("common.cancel")}
            </button>
          </div>
        </>
      ) : (
        saved !== null && (
          <div className="flex flex-wrap items-center gap-4">
            {saved ? (
              <div className="rounded-xl border border-ink/10 bg-white px-4 py-3 text-ink">
                <Signature path={saved} className="h-16 w-52" />
              </div>
            ) : (
              <p className="text-sm text-ink/55">{t("signature.none")}</p>
            )}
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <button type="button" className={saved ? btnSecondary : btnPrimary} disabled={saving} onClick={() => setDrawing(true)}>
                  <PenLine className="h-4 w-4" />
                  {t(saved ? "signature.change" : "signature.draw")}
                </button>
                {saved && (
                  <button type="button" className={btnSecondary} disabled={saving} onClick={() => void save("")}>
                    <Trash2 className="h-4 w-4" />
                    {t("signature.remove")}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      )}
    </div>
  );
}
