"use client";

import "./globals.css";

// Replaces the root layout when it fails, so it brings its own <html>, <body> and styles.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="id">
      <body className="flex min-h-dvh items-center justify-center bg-frame p-4 font-sans">
        <main className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card bg-surface p-8 text-center">
          <h1 className="text-xl font-bold">Aplikasi gagal dimuat</h1>
          <p className="text-sm text-muted">
            Coba lagi beberapa saat lagi. Bila masalah berlanjut, hubungi admin.
            {error.digest ? ` (Kode: ${error.digest})` : ""}
          </p>
          <button
            type="button"
            onClick={() => retry()}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-chip bg-surface-dark px-5 text-sm font-semibold text-white"
          >
            Coba lagi
          </button>
        </main>
      </body>
    </html>
  );
}
