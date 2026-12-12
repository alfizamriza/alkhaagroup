import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { z } from "zod";
import { requireRole } from "@/lib/auth/session";
import { canConvert, type BookingStatus } from "@/lib/booking";
import { normalizePhone } from "@/lib/customer";
import { formatDateLong, todayJakarta } from "@/lib/format";
import { isMidtransConfigured } from "@/lib/midtrans";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";
import { loadDayTransactions, recapOf } from "../day-data";
import { DayRecapCard, DayTransactionList } from "../day-view";
import { KasirView, type FromBooking, type KasirCatalog, type OpenQris } from "./kasir-view";

export const metadata: Metadata = { title: "Kasir · Alkhaa Group" };

export default async function KasirPage({ searchParams }: PageProps<"/barber/kasir">) {
  const profile = await requireRole("super_admin", "kasir_barber");
  const sp = await searchParams;
  const bookingId = z.uuid().safeParse(sp.booking).success ? (sp.booking as string) : null;
  const supabase = await createClient();
  const today = todayJakarta();
  const midtrans = isMidtransConfigured();
  const [barbers, cats, services, payments, todayRows, qrisRows] = await Promise.all([
    supabase.from("barbers_pick").select("id, name, photo_path, is_active").eq("is_active", true).order("name"),
    supabase.from("service_categories").select("id, name").order("sort_order").order("name"),
    supabase
      .from("services")
      .select("id, category_id, name, description, price, is_flexible_price, is_addon")
      .eq("is_active", true)
      .order("price"),
    supabase.from("payment_methods").select("id, name, requires_proof, gateway").eq("is_active", true).order("name"),
    loadDayTransactions(today, false),
    // Own QRIS orders still open: paid but not saved, or waiting and not expired (RLS: own rows).
    midtrans
      ? supabase
          .from("midtrans_payments")
          .select("order_id, status, amount, expiry_time, barber_id, booking_id")
          .eq("created_by", profile.id)
          .is("finalized_at", null)
          .or(`status.eq.settlement,and(status.eq.pending,expiry_time.gt.${new Date().toISOString()})`)
          .order("created_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const booking = bookingId
    ? (
        await supabase
          .from("bookings")
          .select("id, customer_name, customer_phone, booking_date, booking_time, status, transaction_id, service_id, barber_id")
          .eq("id", bookingId)
          .maybeSingle()
      ).data
    : null;
  if (barbers.error || cats.error || services.error || payments.error) throw new Error("Gagal memuat data kasir.");

  const svc = services.data ?? [];
  const catalog: KasirCatalog = {
    barbers: (barbers.data ?? []).map((b) => ({ id: b.id!, name: b.name ?? "-", photoPath: b.photo_path })),
    categories: (cats.data ?? []).filter((c) => svc.some((s) => s.category_id === c.id)),
    services: svc.map((s) => ({
      id: s.id,
      categoryId: s.category_id,
      name: s.name,
      description: s.description,
      price: Number(s.price),
      isFlexible: s.is_flexible_price,
      isAddon: s.is_addon,
    })),
    // The Midtrans method is offered only when the server key is set.
    payments: (payments.data ?? [])
      .filter((p) => midtrans || !p.gateway)
      .map((p) => ({ id: p.id, name: p.name, requiresProof: p.requires_proof, gateway: !!p.gateway })),
  };
  const openQris: OpenQris[] = (qrisRows.data ?? []).map((q) => ({
    orderId: q.order_id,
    amount: Number(q.amount),
    expiry: q.expiry_time,
    status: q.status === "settlement" ? "settlement" : "pending",
    barberName: catalog.barbers.find((b) => b.id === q.barber_id)?.name ?? "-",
    fromBooking: !!q.booking_id,
  }));

  // "Jadikan transaksi": prefill from the booking. The link itself is validated again in the database.
  let fromBooking: FromBooking | null = null;
  // Booking -> CRM customer by phone number (RLS: kasir and Super Admin read customers).
  const bookingPhone = booking ? normalizePhone(booking.customer_phone) : null;
  const bookingCustomer = bookingPhone
    ? ((await supabase.from("customers").select("id, name, phone").eq("phone", bookingPhone).maybeSingle()).data ?? null)
    : null;
  let bookingError: string | null = null;
  if (bookingId) {
    if (!booking) bookingError = "Booking tidak ditemukan.";
    else if (!canConvert(booking.status as BookingStatus, booking.transaction_id))
      bookingError = booking.transaction_id ? "Booking ini sudah dijadikan transaksi." : "Booking yang ditolak atau dibatalkan tidak bisa dijadikan transaksi.";
    else
      fromBooking = {
        id: booking.id,
        customerName: booking.customer_name,
        customerPhone: bookingPhone,
        customer: bookingCustomer,
        label: `${booking.customer_name} · ${booking.booking_date === today ? "hari ini" : booking.booking_date} ${booking.booking_time.slice(0, 5)}`,
        barberId: catalog.barbers.some((b) => b.id === booking.barber_id) ? booking.barber_id : null,
        serviceId: catalog.services.some((x) => x.id === booking.service_id) ? booking.service_id : null,
      };
  }

  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/kasir" />
      <PageHeader title="Kasir" eyebrow={<span className="text-sm text-muted">{formatDateLong(new Date())}</span>} />
      <KasirView catalog={catalog} userId={profile.id} fromBooking={fromBooking} bookingError={bookingError} openQris={openQris} />
      <section className="flex flex-col gap-4" aria-labelledby="hari-ini">
        <h2 id="hari-ini" className="text-xl font-semibold">
          Transaksi hari ini
        </h2>
        <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
          <DayRecapCard recap={recapOf(todayRows, false)} title="Rekap hari ini" />
          <DayTransactionList rows={todayRows} emptyText="Belum ada transaksi hari ini" />
        </div>
      </section>
    </div>
  );
}
