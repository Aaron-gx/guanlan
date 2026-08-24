"use client";

import { useEffect } from "react";

/** AI 深批期间防浏览器休眠（Screen Wake Lock API，不支持的浏览器静默跳过）。 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<Sentinel> } };
    if (active && nav.wakeLock) {
      nav.wakeLock
        .request("screen")
        .then((s) => {
          if (cancelled) s.release().catch(() => {});
          else sentinel = s;
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
