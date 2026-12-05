"use client";

import { PageError } from "@/components/ui/page-error";

export default function BookingError(props: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-2xl p-4 sm:p-6">
      <PageError {...props} title="Halaman booking belum bisa dimuat" message="Periksa koneksi internet lalu coba lagi." />
    </main>
  );
}
