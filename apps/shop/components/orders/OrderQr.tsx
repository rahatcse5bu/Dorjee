"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** A QR code as crisp SVG (sharp on A4 and thermal printers alike). */
export function OrderQr({ url, size, className = "" }: { url: string; size: string; className?: string }) {
  const [svg, setSvg] = useState("");

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then((markup) => !cancelled && setSvg(markup))
      .catch(() => !cancelled && setSvg(""));
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!svg) return <div className={className} style={{ width: size, height: size }} />;
  // The markup comes from the QR library for our own URL.
  return <div className={`[&>svg]:h-full [&>svg]:w-full ${className}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Link to an order's public status page, opened by scanning the memo's QR. */
export function trackUrl(token: string) {
  return `${window.location.origin}/t/${token}`;
}
