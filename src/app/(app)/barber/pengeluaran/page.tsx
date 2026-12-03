import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { todayJakarta } from "@/lib/format";
import { MEDIA_BUCKET, receiptFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { BarberTabs } from "../barber-tabs";
import { ExpenseView, type ExpenseRow } from "./expense-view";

export const metadata: Metadata = { title: "Pengeluaran Barber · Alkhaa Group" };

const RECEIPT_URL_SECONDS = 600;

function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

export default async function ExpensesPage({ searchParams }: PageProps<"/barber/pengeluaran">) {
  const profile = await requireRole("super_admin", "kasir_barber");
  const sp = await searchParams;
  const today = todayJakarta();
  const current = today.slice(0, 7);
  const month = typeof sp.bulan === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.bulan) && sp.bulan <= current ? sp.bulan : current;

  const supabase = await createClient();
  const [cats, list] = await Promise.all([
    supabase.from("expense_categories").select("id, name").eq("business", "barber").eq("is_active", true).order("name"),
    supabase
      .from("expenses")
      .select("id, expense_date, amount, description, receipt_path, created_by, created_at, expense_categories(name), profiles!expenses_created_by_fkey(full_name)")
      .eq("business", "barber")
      .gte("expense_date", `${month}-01`)
      .lt("expense_date", `${shiftMonth(month, 1)}-01`)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  if (cats.error || list.error) throw new Error("Gagal memuat pengeluaran.");

  // Private bucket: short-lived signed URLs, generated on the server.
  const paths = (list.data ?? []).map((e) => e.receipt_path).filter((p): p is string => !!p);
  const urls: Record<string, string> = {};
  if (paths.length) {
    const { data } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, RECEIPT_URL_SECONDS);
    for (const s of data ?? []) if (s.path && s.signedUrl) urls[s.path] = s.signedUrl;
  }

  const rows: ExpenseRow[] = (list.data ?? []).map((e) => ({
    id: e.id,
    date: e.expense_date,
    amount: Number(e.amount),
    description: e.description,
    category: (e.expense_categories as { name: string } | null)?.name ?? "-",
    // Kasir can only read their own profile (RLS), so other names are not shown to them.
    by: e.created_by === profile.id ? "Anda" : ((e.profiles as { full_name: string } | null)?.full_name ?? "Pengguna lain"),
    receiptUrl: e.receipt_path ? (urls[e.receipt_path] ?? null) : null,
    hasReceipt: !!e.receipt_path,
  }));

  const nav = "inline-flex size-11 items-center justify-center rounded-full bg-surface hover:bg-white/70";
  return (
    <div className="flex flex-col gap-6">
      <BarberTabs role={profile.role} current="/barber/pengeluaran" />
      <PageHeader
        title="Pengeluaran Barber"
        eyebrow={
          <span className="flex items-center gap-2 text-sm text-muted">
            <Link href={`/barber/pengeluaran?bulan=${shiftMonth(month, -1)}`} className={nav} aria-label="Bulan sebelumnya">
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <span className="min-w-32 text-center font-medium text-ink">{monthLabel(month)}</span>
            {month < current && (
              <Link href={`/barber/pengeluaran?bulan=${shiftMonth(month, 1)}`} className={nav} aria-label="Bulan berikutnya">
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </span>
        }
      />
      <ExpenseView
        rows={rows}
        categories={cats.data ?? []}
        receiptFolder={receiptFolder("barber", profile.id)}
        today={today}
        minDate={profile.role === "kasir_barber" ? shiftDays(today, -7) : undefined}
      />
    </div>
  );
}

function shiftDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}
