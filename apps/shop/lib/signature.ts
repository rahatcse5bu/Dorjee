/** A signature is SVG path text, "M10 20L12 24…" per pen stroke, on a pad this size. The API accepts only this form. */
export const PAD = { width: 600, height: 200 };
/** Same limit as the API; far more than a signature needs. */
export const MAX_SIGNATURE = 30_000;

export type Point = [number, number];

const clamp = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n)));

/** Strokes as path text. A tap is a line to itself, which draws a dot. */
export function toPath(strokes: Point[][]) {
  return strokes
    .filter((stroke) => stroke.length > 0)
    .map((stroke) => {
      const [first, ...rest] = stroke.map(([x, y]) => `${clamp(x, PAD.width)} ${clamp(y, PAD.height)}`);
      return `M${first}${(rest.length ? rest : [first]).map((p) => `L${p}`).join("")}`;
    })
    .join("");
}

/** A viewBox just around the drawing, so a small signature still fills its place on the memo. */
export function signatureBox(path: string) {
  const n = (path.match(/\d+/g) ?? []).map(Number);
  const xs = n.filter((_, i) => i % 2 === 0);
  const ys = n.filter((_, i) => i % 2 === 1);
  const pad = 6;
  const [x, y] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  return `${x} ${y} ${Math.max(...xs) + pad - x} ${Math.max(...ys) + pad - y}`;
}
