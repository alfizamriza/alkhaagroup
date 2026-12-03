"use client";

import { RotateCcw } from "lucide-react";
import { PillButton } from "@/components/ui/pill-button";

export default function AppError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-card bg-surface p-6">
      <h1 className="text-xl font-bold">Terjadi kesalahan</h1>
      <p className="text-sm text-muted">
        Halaman gagal dimuat. Coba lagi, atau hubungi admin bila masalah berlanjut.
        {error.digest ? ` (Kode: ${error.digest})` : ""}
      </p>
      <PillButton onClick={() => retry()} icon={<RotateCcw className="size-4" aria-hidden />}>
        Coba lagi
      </PillButton>
    </div>
  );
}
