"use client";

import { RotateCcw } from "lucide-react";
import { PillButton } from "@/components/ui/pill-button";

/** Shared body for error.tsx boundaries (Indonesian message, retry button, error digest). */
export function PageError({
  error,
  retry,
  title = "Terjadi kesalahan",
  message = "Halaman gagal dimuat. Coba lagi, atau hubungi admin bila masalah berlanjut.",
}: {
  error: Error & { digest?: string };
  retry: () => void;
  title?: string;
  message?: string;
}) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-card bg-surface p-6">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="text-sm text-muted">
        {message}
        {error.digest ? ` (Kode: ${error.digest})` : ""}
      </p>
      <PillButton onClick={() => retry()} icon={<RotateCcw className="size-4" aria-hidden />}>
        Coba lagi
      </PillButton>
    </div>
  );
}
