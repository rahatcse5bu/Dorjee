"use client";

import { useEffect } from "react";
import { API_BASE } from "./api";

const DAY_MS = 86_400_000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

/** When the token was issued, read from its payload; null if it can't be read. */
function issuedAt(token: string): number | null {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { iat } = JSON.parse(atob(part.padEnd(part.length + ((4 - (part.length % 4)) % 4), "="))) as { iat?: number };
    return typeof iat === "number" ? iat * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Keeps an active user signed in: once a token is a day old, it is swapped for
 * a fresh one in the background. Checked on load, when the tab regains focus,
 * and hourly. A user who doesn't open the app for the whole sign-in period
 * (30 days by default) has to sign in again.
 */
export function useSessionRefresh<T>({
  getToken,
  path,
  save,
}: {
  getToken: () => string | null;
  path: string;
  save: (result: T) => void;
}) {
  useEffect(() => {
    let busy = false;
    const run = async () => {
      const token = getToken();
      if (!token || busy) return;
      const iat = issuedAt(token);
      if (iat !== null && Date.now() - iat < DAY_MS) return;
      busy = true;
      try {
        const response = await fetch(`${API_BASE}${path}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        // A token that was refused is handled by the next normal request (it signs the user out).
        if (response.ok) save((await response.json()) as T);
      } catch {
        // Offline; try again later.
      } finally {
        busy = false;
      }
    };
    void run();
    const timer = window.setInterval(() => void run(), CHECK_EVERY_MS);
    const onFocus = () => void run();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
}
