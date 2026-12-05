import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate } from "@/lib/barber-day";
import type { BookingStatus } from "@/lib/booking";
import { formatDateLong, todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";
import { BookingView, type BookingRow } from "./booking-view";

export const metadata: Metadata = { title: "Booking · Alkhaa Group" };

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

export default async function BookingPage({ searchParams }: PageProps<"/barber/booking">) {
  const profile = await requireRole("super_admin", "kasir_barber");
  const sp = await searchParams;
  const date = isIsoDate(sp.tanggal) ? sp.tanggal : todayJakarta();
  const supabase = await createClient();
  const [bookings, barbers] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, customer_name, customer_phone, booking_time, status, notes, transaction_id, barber_id, services(name)")
      .eq("booking_date", date)
      .order("booking_time"),
    supabase.from("barbers_pick").select("id, name"),
  ]);
  if (bookings.error || barbers.error) throw new Error("Gagal memuat booking.");
  const barberName = new Map((barbers.data ?? []).map((b) => [b.id, b.name ?? "-"]));
  const rows: BookingRow[] = (bookings.data ?? []).map((b) => ({
    id: b.id,
    customerName: b.customer_name,
    phone: b.customer_phone,
    time: b.booking_time.slice(0, 5),
    status: b.status as BookingStatus,
    notes: b.notes,
    transactionId: b.transaction_id,
    serviceName: (b.services as { name: string } | null)?.name ?? "-",
    barberName: b.barber_id ? (barberName.get(b.barber_id) ?? "-") : null,
  }));

  const nav = "inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-surface hover:bg-white/70";
  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/booking" />
      <PageHeader
        title="Booking"
        eyebrow={<span className="text-sm text-muted">{formatDateLong(`${date}T12:00:00+07:00`)}</span>}
        action={
          <form method="get" className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            <Link href={`/barber/booking?tanggal=${shiftDate(date, -1)}`} className={nav} aria-label="Hari sebelumnya">
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <label className="sr-only" htmlFor="tanggal">
              Tanggal
            </label>
            <input
              id="tanggal"
              name="tanggal"
              type="date"
              defaultValue={date}
              className="min-h-11 min-w-0 flex-1 rounded-chip bg-surface px-4 text-sm outline-none focus:ring-2 focus:ring-ink sm:flex-none"
            />
            <button type="submit" className="inline-flex min-h-11 shrink-0 items-center rounded-chip bg-surface-dark px-4 text-sm font-semibold text-white">
              Tampilkan
            </button>
            <Link href={`/barber/booking?tanggal=${shiftDate(date, 1)}`} className={nav} aria-label="Hari berikutnya">
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </form>
        }
      />
      <BookingView key={date} rows={rows} />
    </div>
  );
}
