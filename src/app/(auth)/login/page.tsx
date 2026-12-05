import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { KOST_BUILDING } from "@/lib/kost-photos";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk · Alkhaa Group" };

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="grid w-full max-w-sm gap-3 rounded-[32px] bg-bg p-3 lg:max-w-5xl lg:grid-cols-[1.25fr_1fr]">
        {/* Photo of the kost: banner above the form on phones, large panel beside it on desktop. */}
        <div className="relative h-44 overflow-hidden rounded-card sm:h-56 lg:h-auto lg:min-h-[560px]">
          <Image
            src={KOST_BUILDING.src}
            alt={KOST_BUILDING.alt}
            fill
            priority
            placeholder="blur"
            sizes="(min-width: 1024px) 560px, 384px"
            className="object-cover"
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
          <p className="absolute inset-x-5 bottom-5 text-white">
            <span className="block text-lg font-extrabold uppercase tracking-tight lg:text-2xl">Alkhaa Group</span>
            <span className="text-sm text-white/80">Kost dan TRJ Barbershop</span>
          </p>
        </div>
        <div className="flex flex-col justify-center gap-6 rounded-card bg-surface p-6 sm:p-8">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static app icon */}
            <img src="/icons/icon-192.png" alt="" width={40} height={40} className="size-10 rounded-[12px]" />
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
