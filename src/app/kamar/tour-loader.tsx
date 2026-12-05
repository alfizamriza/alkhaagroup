"use client";

import dynamic from "next/dynamic";

const KostTour = dynamic(() => import("./kost-tour"), {
  ssr: false,
  loading: () => (
    <div role="status" aria-label="Memuat tur 3D" className="flex flex-col gap-3">
      <div className="h-[52px] w-64 animate-pulse rounded-chip bg-surface" />
      <div className="flex h-[62dvh] max-h-[720px] min-h-80 items-center justify-center rounded-card bg-surface text-sm text-muted">
        Memuat tur 3D…
      </div>
    </div>
  ),
});

export function TourLoader() {
  return <KostTour />;
}
