"use client";

import { PageError } from "@/components/ui/page-error";

export default function LoginError(props: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <PageError {...props} title="Halaman masuk gagal dimuat" message="Periksa koneksi internet lalu coba lagi." />
      </div>
    </main>
  );
}
