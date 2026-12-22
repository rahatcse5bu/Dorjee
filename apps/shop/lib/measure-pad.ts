/** What one key on the measurement pad does to the typed value. Values stay plain decimals ("38.5"). */
export type PadKey = `${number}` | "." | "back" | "clear" | { fraction: number } | { step: number };

const MAX_LENGTH = 6;
const tidy = (n: number) => String(Math.round(n * 100) / 100);

export function applyKey(value: string, key: PadKey): string {
  if (key === "clear") return "";
  if (key === "back") return value.slice(0, -1);
  if (key === ".") return value.includes(".") ? value : `${value || "0"}.`;
  if (typeof key === "object") {
    const n = Number(value) || 0;
    // A fraction replaces what's after the point: 38.75 then ½ gives 38.5.
    if ("fraction" in key) return tidy(Math.trunc(n) + key.fraction);
    return tidy(Math.max(0, n + key.step));
  }
  if (value.length >= MAX_LENGTH || /\.\d{2}$/.test(value)) return value;
  return value === "0" ? key : value + key;
}
