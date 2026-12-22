"use client";

import { ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Check, Delete, Keyboard } from "lucide-react";
import { useI18n } from "../../lib/i18n";
import { applyKey, PadKey } from "../../lib/measure-pad";

export type EntryMode = "pad" | "keyboard";

const MODE_KEY = "dorjee_measure_entry";
const MODE_EVENT = "dorjee:measure-entry";

/** How this device enters measurements; touch screens start on the pad, others on the keyboard. */
export function useEntryMode(): [EntryMode, (mode: EntryMode) => void] {
  const [mode, setMode] = useState<EntryMode>("keyboard");
  useEffect(() => {
    const read = () => {
      const saved = window.localStorage.getItem(MODE_KEY);
      setMode(saved === "pad" || saved === "keyboard" ? saved : window.matchMedia("(pointer: coarse)").matches ? "pad" : "keyboard");
    };
    read();
    window.addEventListener(MODE_EVENT, read);
    return () => window.removeEventListener(MODE_EVENT, read);
  }, []);
  const choose = (next: EntryMode) => {
    window.localStorage.setItem(MODE_KEY, next);
    window.dispatchEvent(new Event(MODE_EVENT));
  };
  return [mode, choose];
}

/** Moves to the next measurement box on the screen; false when this was the last one. */
export function focusNextMeasurement(from: HTMLElement | null) {
  const all = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-measurement]:not([disabled])"));
  const next = all[all.indexOf(from as HTMLInputElement) + 1];
  next?.focus();
  return !!next;
}

/** A tailor's number pad under the screen: digits, ¼ ½ ¾, and ½-inch steps. */
export function MeasurementPad({
  label,
  value,
  onChange,
  onNext,
  onDone,
  onKeyboard,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onNext: () => void;
  onDone: () => void;
  onKeyboard: () => void;
}) {
  const { t, num } = useI18n();
  const press = (key: PadKey) => onChange(applyKey(value, key));
  const Key = ({ k, children, className = "" }: { k: PadKey; children: ReactNode; className?: string }) => (
    <button
      type="button"
      onClick={() => press(k)}
      className={`flex h-12 items-center justify-center rounded-xl text-lg font-semibold text-ink shadow-sm ring-1 ring-ink/10 active:scale-95 ${className || "bg-white"}`}
    >
      {children}
    </button>
  );

  return createPortal(
    <div
      // Taps on the pad must not take focus from the measurement box.
      onPointerDown={(e) => e.preventDefault()}
      role="group"
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-[60] border-t border-ink/10 bg-paper/95 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 shadow-[0_-12px_30px_-12px_rgba(22,32,50,0.25)] backdrop-blur"
    >
      <div className="mx-auto max-w-md">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="truncate text-sm text-ink/60">
            {label}: <span className="text-lg font-bold text-ink">{value ? value.replace(/\d/g, (d) => num(Number(d))) : "—"}</span>
          </p>
          <button type="button" onClick={onKeyboard} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-ink/60 hover:bg-ink/5 hover:text-teal">
            <Keyboard className="h-4 w-4" />
            {t("measure.keyboard")}
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {["7", "8", "9"].map((d) => <Key key={d} k={d as PadKey}>{num(Number(d))}</Key>)}
          <Key k={{ step: 0.5 }} className="bg-teal/10 text-teal">+{num(0.5)}</Key>
          {["4", "5", "6"].map((d) => <Key key={d} k={d as PadKey}>{num(Number(d))}</Key>)}
          <Key k={{ step: -0.5 }} className="bg-teal/10 text-teal">−{num(0.5)}</Key>
          {["1", "2", "3"].map((d) => <Key key={d} k={d as PadKey}>{num(Number(d))}</Key>)}
          <Key k="back" className="bg-ink/[0.04]"><Delete className="h-5 w-5" aria-label={t("measure.back")} /></Key>
          <Key k=".">.</Key>
          <Key k="0">{num(0)}</Key>
          <Key k="clear" className="bg-ink/[0.04] text-sm text-ink/70">{t("measure.clear")}</Key>
          <button type="button" onClick={onDone} className="flex h-12 items-center justify-center gap-1 rounded-xl bg-ink/80 text-sm font-semibold text-white active:scale-95">
            <Check className="h-4 w-4" />
            {t("measure.done")}
          </button>
          {[0.25, 0.5, 0.75].map((f, i) => (
            <Key key={f} k={{ fraction: f }} className="bg-brass/10 text-brass">{["¼", "½", "¾"][i]}</Key>
          ))}
          <button type="button" onClick={onNext} className="flex h-12 items-center justify-center gap-1 rounded-xl bg-teal text-sm font-semibold text-white active:scale-95">
            {t("measure.next")}
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
