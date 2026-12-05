"use client";

import { PageError } from "@/components/ui/page-error";

export default function KamarError(props: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-5xl p-4 sm:p-6">
      <PageError {...props} title="Tur 3D belum bisa dimuat" message="Periksa koneksi internet lalu coba lagi." />
    </main>
  );
}
