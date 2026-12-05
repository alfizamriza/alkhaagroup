"use client";

import { useEffect } from "react";

// Registers public/sw.js (offline page only) in production builds.
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Not fatal: the app works without it, only the offline page is missing.
    });
  }, []);
  return null;
}
