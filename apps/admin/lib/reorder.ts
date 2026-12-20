"use client";

import { KeyboardEvent, PointerEvent, useState } from "react";

/** The list with the item at `from` moved to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export interface Drag {
  list: string;
  from: number;
  /** Where the item lands if dropped now; `from` means nowhere. */
  over: number;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };

/**
 * Reorder by a grip handle, with mouse, touch (the grip has touch-action: none) or
 * arrow keys. Nothing moves until the drop, so the dragged element stays put under
 * the pointer. Mark each list with data-reorder-list and each item with
 * data-reorder-index={index}.
 *
 * shortcut: copied from apps/shop/lib/reorder.ts (no shared React package); keep both in step, share it if a third app needs it.
 */
export function useReorder(onMove: (list: string, from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);

  function grip(list: string, index: number, count: number) {
    return {
      "data-grip": "",
      onPointerDown(e: PointerEvent<HTMLElement>) {
        const box = e.currentTarget.closest<HTMLElement>("[data-reorder-list]");
        if (e.button !== 0 || !box) return;
        e.preventDefault(); // no text selection while dragging
        let over = index;
        setDrag({ list, from: index, over });
        const track = (ev: globalThis.PointerEvent) => {
          const r = box.getBoundingClientRect();
          const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
          const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-reorder-index]");
          // Off the list means "put it back"; the gap between items keeps the last spot.
          const next = !inside ? index : hit && box.contains(hit) ? Number(hit.dataset.reorderIndex) : over;
          if (next !== over) setDrag({ list, from: index, over: (over = next) });
        };
        const end = (ev: globalThis.PointerEvent) => {
          window.removeEventListener("pointermove", track);
          window.removeEventListener("pointerup", end);
          window.removeEventListener("pointercancel", end);
          setDrag(null);
          if (ev.type === "pointerup" && over !== index) onMove(list, index, over);
        };
        window.addEventListener("pointermove", track);
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
      },
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        const to = index + (STEPS[e.key] ?? 0);
        if (to === index || to < 0 || to >= count) return;
        e.preventDefault();
        const box = e.currentTarget.closest("[data-reorder-list]");
        onMove(list, index, to);
        // React may move the focused grip in the DOM, which drops focus: put it back.
        requestAnimationFrame(() => box?.querySelector<HTMLElement>(`[data-reorder-index="${to}"] [data-grip]`)?.focus());
      },
    };
  }

  return { drag, grip };
}
