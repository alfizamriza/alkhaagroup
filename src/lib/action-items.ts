import "server-only";
import type { Role } from "@/lib/auth/roles";
import { todayJakarta } from "@/lib/format";
import { CONTRACT_REMINDER_DAYS } from "@/lib/kost";
import { addDays } from "@/lib/report-period";
import type { StatusTone } from "@/components/ui/status-dot";
import { createClient } from "@/lib/supabase/server";

// "Perlu ditindak" list behind the bell in the top bar. Count-only queries (head: true) with the
// user's session, so RLS limits every role to its own data. Only items that need an action.

export type ActionItem = { key: string; label: string; count: number; href: string; tone: StatusTone };
export type ActionItemsResult = { items: ActionItem[]; failed: boolean };

const DUE_SOON_DAYS = 3;

export async function loadActionItems(role: Role, userId: string): Promise<ActionItemsResult> {
  const supabase = await createClient();
  const today = todayJakarta();
  const barber = role === "kasir_barber" || role === "super_admin";
  const kost = role === "admin_kost" || role === "super_admin";
  const head = { count: "exact" as const, head: true };

  type Spec = { key: string; label: string; href: string; tone: StatusTone; query: PromiseLike<{ count: number | null; error: unknown }> };
  const specs: Spec[] = [];
  if (barber) {
    specs.push({
      key: "booking",
      label: "Booking menunggu konfirmasi (hari ini dan besok)",
      href: "/barber/booking",
      tone: "warn",
      query: supabase.from("bookings").select("id", head).eq("status", "menunggu").gte("booking_date", today).lte("booking_date", addDays(today, 1)),
    });
    const qris = supabase.from("midtrans_payments").select("id", head).eq("status", "settlement").is("finalized_at", null);
    specs.push({
      key: "qris",
      label: role === "kasir_barber" ? "QRIS Midtrans lunas, transaksi belum tersimpan" : "QRIS Midtrans lunas, belum disimpan kasir",
      href: "/barber/kasir",
      tone: "danger",
      // Only the kasir who created an order can save it; Super Admin sees all of them (RLS).
      query: role === "kasir_barber" ? qris.eq("created_by", userId) : qris,
    });
  }
  if (kost) {
    specs.push(
      {
        key: "telat",
        label: "Tagihan kost telat",
        href: "/kost/tagihan?status=telat",
        tone: "danger",
        query: supabase.from("v_rent_invoices").select("id", head).eq("is_overdue", true),
      },
      {
        key: "jatuh-tempo",
        label: `Tagihan jatuh tempo dalam ${DUE_SOON_DAYS} hari`,
        href: "/kost/tagihan?status=belum",
        tone: "warn",
        query: supabase.from("v_rent_invoices").select("id", head).neq("status", "lunas").gte("due_date", today).lte("due_date", addDays(today, DUE_SOON_DAYS)),
      },
      {
        key: "kontrak",
        label: `Kontrak penghuni berakhir dalam ${CONTRACT_REMINDER_DAYS} hari atau sudah lewat`,
        href: "/kost",
        tone: "warn",
        query: supabase.from("tenants").select("id", head).eq("status", "aktif").not("end_date", "is", null).lte("end_date", addDays(today, CONTRACT_REMINDER_DAYS)),
      },
    );
  }
  if (role === "super_admin") {
    specs.push({ key: "stok", label: "Stok menipis", href: "/pengaturan/stok", tone: "warn", query: supabase.from("v_low_stock").select("id", head) });
  }

  const results = await Promise.all(specs.map((s) => s.query));
  const failed = results.some((r) => r.error);
  const items = specs
    .map((s, i) => ({ key: s.key, label: s.label, href: s.href, tone: s.tone, count: results[i].error ? 0 : (results[i].count ?? 0) }))
    .filter((i) => i.count > 0);
  return { items, failed };
}
