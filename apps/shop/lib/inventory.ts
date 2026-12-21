import type { TranslationKey } from "./i18n";

/** Built-in stock types and units: every shop's lists start as these and are edited in Settings. */
export const MATERIAL_CATEGORIES: readonly string[] = ["fabric", "thread", "button", "lining", "zipper", "lace", "other"];
export const MATERIAL_UNITS: readonly string[] = ["yard", "meter", "piece", "reel", "packet", "dozen", "kg"];

/** Built-in keys are translated; a shop's own words show as typed. */
export function stockLabel(t: (key: TranslationKey) => string, kind: "cat" | "unit", value: string) {
  const builtIn = kind === "cat" ? MATERIAL_CATEGORIES : MATERIAL_UNITS;
  return builtIn.includes(value) ? t(`stock.${kind}.${value}` as TranslationKey) : value;
}

export type MovementType = "in" | "out" | "adjust";

export interface Material {
  _id: string;
  name: string;
  /** A built-in key (MATERIAL_CATEGORIES) or the shop's own word. */
  category: string;
  color?: string | null;
  colorHex?: string | null;
  unit: string;
  quantity: number;
  lowStockAt?: number | null;
  /** Absent for users who can't see payments. */
  costPerUnit?: number | null;
  supplier?: string | null;
  notes?: string | null;
  lowStock: boolean;
  outOfStock: boolean;
}

export interface MaterialList {
  items: Material[];
  summary: { count: number; lowStock: number; outOfStock: number; stockValue?: number };
}

export interface StockMovement {
  _id: string;
  type: MovementType;
  change: number;
  balance: number;
  note?: string;
  orderNo?: number | null;
  costPerUnit?: number | null;
  byName?: string | null;
  createdAt: string;
}

/** Quantities are kept to 2 decimals. */
export const round2 = (n: number) => Math.round(n * 100) / 100;
