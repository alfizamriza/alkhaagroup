import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";
import type { CurrentProfile } from "@/lib/auth/session";
import { saveBarberExpense, saveKostExpense } from "@/lib/expense-actions";
import { todayJakarta } from "@/lib/format";
import { MEDIA_BUCKET, receiptFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { ExpenseView, type ExpenseRow } from "./expense-view";

const RECEIPT_URL_SECONDS = 600;

function shiftMonth(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));

function shiftDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
}

/** Monthly expense list + add form for one business (barber or kost). Server component. */
export async function ExpensesScreen({
  business,
  profile,
  bulan,
  tabs,
}: {
  business: "barber" | "kost";
  profile: CurrentProfile;
  bulan: unknown;
  tabs: ReactNode;
}) {
  const base = `/${business}/pengeluaran`;
  const today = todayJakarta();
  const current = today.slice(0, 7);
  const month = typeof bulan === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(bulan) && bulan <= current ? bulan : current;

  const supabase = await createClient();
  const [cats, list] = await Promise.all([
    supabase.from("expense_categories").select("id, name").eq("business", business).eq("is_active", true).order("name"),
    supabase
      .from("expenses")
      .select("id, expense_date, amount, description, receipt_path, category_id, created_by, created_at, expense_categories(name), profiles!expenses_created_by_fkey(full_name)")
      .eq("business", business)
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
    categoryId: e.category_id,
    // Staff can only read their own profile (RLS), so other names are not shown to them.
    by: e.created_by === profile.id ? "Anda" : ((e.profiles as { full_name: string } | null)?.full_name ?? "Pengguna lain"),
    receiptUrl: e.receipt_path ? (urls[e.receipt_path] ?? null) : null,
    hasReceipt: !!e.receipt_path,
  }));

  const nav = "inline-flex size-11 items-center justify-center rounded-full bg-surface hover:bg-white/70";
  const label = business === "barber" ? "barber" : "kost";
  return (
    <div className="flex flex-col gap-6">
      {tabs}
      <PageHeader
        title={`Pengeluaran ${business === "barber" ? "Barber" : "Kost"}`}
        eyebrow={
          <span className="flex items-center gap-2 text-sm text-muted">
            <Link href={`${base}?bulan=${shiftMonth(month, -1)}`} className={nav} aria-label="Bulan sebelumnya">
              <ChevronLeft className="size-4" aria-hidden />
            </Link>
            <span className="min-w-32 text-center font-medium text-ink">{monthLabel(month)}</span>
            {month < current && (
              <Link href={`${base}?bulan=${shiftMonth(month, 1)}`} className={nav} aria-label="Bulan berikutnya">
                <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </span>
        }
      />
      <ExpenseView
        rows={rows}
        categories={cats.data ?? []}
        receiptFolder={receiptFolder(business, profile.id)}
        today={today}
        minDate={profile.role === "super_admin" ? undefined : shiftDays(today, -7)}
        action={business === "barber" ? saveBarberExpense : saveKostExpense}
        businessLabel={label}
        canCorrect={profile.role === "super_admin"}
      />
    </div>
  );
}
