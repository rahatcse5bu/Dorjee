import { CSSProperties } from "react";
import { signatureBox } from "../../lib/signature";

/** The shop's saved signature, scaled to fit the given size, in the text colour. */
export function Signature({ path, className = "", style }: { path: string; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={signatureBox(path)} className={className} style={style} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {/* The line keeps its thickness however much the drawing is scaled. */}
      <path d={path} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
