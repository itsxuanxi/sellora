"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const EVERY_MS = 60_000;
/** Returning to the tab refreshes at once, but not on every quick switch. */
const MIN_GAP_MS = 15_000;

/**
 * Keeps an open ranking current. New data can arrive while a page sits open —
 * an import in another tab, a teammate's change, the daily run — so the page
 * re-reads it while visible. `router.refresh` keeps typed form values and
 * scroll position.
 */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(refresh, EVERY_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
