"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** Fixed notice while the device is offline: saving needs the network and is never retried later. */
export function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-50 mx-auto flex max-w-md items-center gap-3 rounded-chip bg-surface-dark px-5 py-3 text-sm text-white shadow-[0_4px_24px_rgba(0,0,0,0.2)]"
    >
      <WifiOff className="size-4 shrink-0 text-accent" aria-hidden />
      <span>Tidak ada koneksi. Data belum bisa disimpan sampai internet kembali.</span>
    </div>
  );
}
