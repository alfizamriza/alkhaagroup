import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk · Alkhaa Group" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-[32px] bg-bg p-3">
        <div className="flex flex-col gap-6 rounded-card bg-surface p-6 sm:p-8">
          <div className="flex items-center gap-2">
            <span
              aria-hidden
              className="inline-flex size-10 items-center justify-center rounded-full bg-surface-dark text-xs font-extrabold text-accent"
            >
              AG
            </span>
            <span className="text-base font-bold tracking-tight">Alkhaa Group</span>
          </div>
          <div>
            <h1 className="text-3xl font-extrabold uppercase tracking-tight">Masuk</h1>
            <p className="mt-1 text-sm text-muted">Pembukuan Kost dan Barbershop</p>
          </div>
          <Suspense fallback={<div className="h-64 animate-pulse rounded-input bg-bg" />}>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
