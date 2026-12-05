import type { Metadata } from "next";
import { PillButton } from "@/components/ui/pill-button";

export const metadata: Metadata = { title: "Halaman tidak ditemukan · Alkhaa Group" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card bg-surface p-8 text-center">
        <p className="text-5xl font-extrabold tabular-nums">404</p>
        <h1 className="text-xl font-bold">Halaman tidak ditemukan</h1>
        <p className="text-sm text-muted">Alamatnya mungkin salah ketik atau datanya sudah dihapus.</p>
        <PillButton href="/" className="w-full">
          Kembali ke beranda
        </PillButton>
      </div>
    </main>
  );
}
