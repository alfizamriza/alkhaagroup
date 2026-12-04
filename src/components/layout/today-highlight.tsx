import "server-only";
import type { Role } from "@/lib/auth/roles";
import { todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

// Short summary for the lime segment of the top bar. Count-only queries (head: true),
// run with the user's session so RLS limits each role to its own data.
export async function TodayHighlight({ role }: { role: Role }) {
  const supabase = await createClient();
  const bookings = () =>
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("booking_date", todayJakarta())
      .not("status", "in", "(ditolak,batal)");
  const unpaid = () => supabase.from("v_rent_invoices").select("id", { count: "exact", head: true }).neq("status", "lunas");
  const overdue = () => supabase.from("v_rent_invoices").select("id", { count: "exact", head: true }).eq("is_overdue", true);

  if (role === "kasir_barber") {
    const b = await bookings();
    return <>{b.error ? "Ringkasan tidak tersedia" : `${b.count ?? 0} booking hari ini`}</>;
  }
  if (role === "admin_kost") {
    const [u, o] = await Promise.all([unpaid(), overdue()]);
    return <>{u.error || o.error ? "Ringkasan tidak tersedia" : `${u.count ?? 0} tagihan belum lunas · ${o.count ?? 0} telat`}</>;
  }
  const [b, u] = await Promise.all([bookings(), unpaid()]);
  return <>{b.error || u.error ? "Ringkasan tidak tersedia" : `${b.count ?? 0} booking · ${u.count ?? 0} tagihan belum lunas`}</>;
}
