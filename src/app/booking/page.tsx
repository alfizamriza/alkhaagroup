import type { Metadata } from "next";
import { Suspense } from "react";
import type { BookingConfig, PublicBarber, PublicCategory, PublicService } from "@/lib/booking-public";
import { todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BookingForm } from "./booking-form";

export const metadata: Metadata = {
  title: "Booking TRJ Barbershop",
  description: "Booking jadwal cukur di TRJ Barbershop tanpa perlu daftar akun.",
};

// Public page (no login). Reads only booking_config() and the public_* views (CLAUDE.md rule 6).
export default function BookingPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-4 p-4 sm:p-6">
      <header className="flex items-center gap-3 rounded-card bg-surface-dark p-5 text-white">
        <span
          aria-hidden
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-extrabold text-accent-ink"
        >
          TRJ
        </span>
        <div>
          <h1 className="text-2xl font-extrabold uppercase tracking-tight">Booking TRJ Barbershop</h1>
          <p className="text-sm text-white/70">Pilih layanan dan jam, tanpa perlu daftar akun.</p>
        </div>
      </header>
      <Suspense fallback={<BookingSkeleton />}>
        <BookingLoader />
      </Suspense>
    </main>
  );
}

async function BookingLoader() {
  const supabase = await createClient();
  const [cfgRes, catRes, svcRes, barberRes] = await Promise.all([
    supabase.rpc("booking_config"),
    supabase.from("public_service_categories").select("id, name, sort_order").order("sort_order"),
    supabase.from("public_services").select("id, category_id, name, description, price, is_flexible_price").order("name"),
    supabase.from("public_barbers").select("id, name, photo_path").order("name"),
  ]);
  if (cfgRes.error || catRes.error || svcRes.error || barberRes.error) {
    return (
      <section role="alert" className="rounded-card bg-surface p-6">
        <h2 className="text-lg font-bold">Halaman booking belum bisa dimuat</h2>
        <p className="mt-1 text-sm text-muted">Periksa koneksi internet lalu muat ulang halaman ini.</p>
      </section>
    );
  }

  const raw = (cfgRes.data ?? {}) as Record<string, unknown>;
  const config: BookingConfig = {
    openTime: String(raw.open_time ?? "10:00").slice(0, 5),
    closeTime: String(raw.close_time ?? "22:00").slice(0, 5),
    slotMinutes: Number(raw.slot_minutes) || 30,
    maxDaysAhead: Number(raw.max_days_ahead) || 14,
  };
  const categories: PublicCategory[] = (catRes.data ?? []).flatMap((c) => (c.id && c.name ? [{ id: c.id, name: c.name }] : []));
  const services: PublicService[] = (svcRes.data ?? []).flatMap((s) =>
    s.id && s.name
      ? [
          {
            id: s.id,
            categoryId: s.category_id,
            name: s.name,
            description: s.description,
            price: Number(s.price ?? 0),
            flexible: !!s.is_flexible_price,
          },
        ]
      : [],
  );
  const barbers: PublicBarber[] = (barberRes.data ?? []).flatMap((b) =>
    b.id && b.name ? [{ id: b.id, name: b.name, photoPath: b.photo_path }] : [],
  );

  if (services.length === 0 || barbers.length === 0) {
    return (
      <section className="rounded-card bg-surface p-6">
        <h2 className="text-lg font-bold">Booking online sedang tidak tersedia</h2>
        <p className="mt-1 text-sm text-muted">
          {services.length === 0 ? "Belum ada layanan yang bisa dibooking." : "Belum ada tukang cukur yang bertugas."} Silakan
          datang langsung atau hubungi barbershop.
        </p>
      </section>
    );
  }

  return (
    <BookingForm
      config={config}
      categories={categories}
      services={services}
      barbers={barbers}
      today={todayJakarta()}
      siteKey={process.env.TURNSTILE_SITE_KEY ?? null}
    />
  );
}

function BookingSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Memuat halaman booking">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-40 animate-pulse rounded-card bg-surface" />
      ))}
    </div>
  );
}
