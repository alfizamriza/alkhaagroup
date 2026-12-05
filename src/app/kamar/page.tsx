import type { Metadata } from "next";
import Image from "next/image";
import { KostPhotoStrip } from "@/components/kost/kost-photo-strip";
import { TourLoader } from "./tour-loader";

export const metadata: Metadata = {
  title: "Tur 3D Kamar Kost Alkhaa",
  description: "Lihat gedung dan kamar kost Alkhaa dalam 3D langsung dari HP: putar gedung, masuk kamar, lihat sekeliling.",
};

// Public page (no login). Static: reads no data, only the 3D models in public/models and the photos.
export default function KamarPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-4 p-4 sm:p-6">
      <header className="flex items-center gap-3 rounded-card bg-surface-dark p-5 text-white">
        <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="size-11 shrink-0 rounded-full" />
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">Tur 3D Kost Alkhaa</h1>
          <p className="text-sm text-white/70">Putar gedung, masuk ke kamar, lalu geser layar untuk melihat sekeliling.</p>
        </div>
      </header>
      <TourLoader />
      <section aria-labelledby="foto-asli" className="flex min-w-0 flex-col gap-3">
        <h2 id="foto-asli" className="text-lg font-bold">
          Foto asli kamar
        </h2>
        <KostPhotoStrip />
      </section>
    </main>
  );
}
