import { ChevronLeft, ChevronRight, History } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, FormMessage, Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { StatusDot, type StatusTone } from "@/components/ui/status-dot";
import { requireRole } from "@/lib/auth/session";
import { isIsoDate, jakartaDayRange } from "@/lib/barber-day";
import { cx } from "@/lib/cx";
import { CORRECTION_ACTION_LABEL, CORRECTION_TABLE_LABEL } from "@/lib/correction";
import { formatDateTime, formatRupiah } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Log Aktivitas · Alkhaa Group" };

const PAGE_SIZE = 50;

const TABLE_LABEL: Record<string, string> = {
  profiles: "Akun",
  payment_methods: "Metode pembayaran",
  expense_categories: "Kategori pengeluaran",
  app_settings: "Pengaturan",
  room_types: "Tipe kamar",
  facilities: "Fasilitas",
  rooms: "Kamar",
  room_facilities: "Fasilitas kamar",
  tenants: "Penghuni",
  rent_invoices: "Tagihan kost",
  rent_payments: "Pembayaran kost",
  service_categories: "Kategori layanan",
  services: "Layanan",
  barbers: "Tukang cukur",
  barber_category_commissions: "Bagi hasil per kategori",
  bookings: "Booking",
  barber_transactions: "Transaksi barber",
  transaction_items: "Item transaksi",
  stock_items: "Stok bahan",
  stock_movements: "Pergerakan stok",
  expenses: "Pengeluaran",
  media_files: "Foto dan dokumen",
  corrections: "Koreksi (dengan alasan)",
};

const ACTIONS: Record<string, { label: string; tone: StatusTone }> = {
  INSERT: { label: "Tambah", tone: "ok" },
  UPDATE: { label: "Ubah", tone: "warn" },
  DELETE: { label: "Hapus", tone: "danger" },
};

// Columns that change on every write and say nothing about what the user did.
const NOISE = new Set(["updated_at"]);
// First present field is used as the record's readable name.
const NAME_FIELDS = ["full_name", "name", "room_number", "service_name", "customer_name", "key", "storage_path", "description"];

type Json = Record<string, unknown> | null;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

function recordName(row: Json) {
  if (!row) return null;
  for (const f of NAME_FIELDS) {
    const v = row[f];
    if (typeof v === "string" && v.trim()) return v.length > 60 ? `${v.slice(0, 57)}...` : v;
  }
  return null;
}

function show(v: unknown) {
  if (v === null || v === undefined) return "kosong";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 77)}...` : s;
}

function changes(oldRow: Json, newRow: Json) {
  if (!oldRow || !newRow) return [];
  return Object.keys({ ...oldRow, ...newRow })
    .filter((k) => !NOISE.has(k) && JSON.stringify(oldRow[k]) !== JSON.stringify(newRow[k]))
    .map((k) => ({ key: k, from: show(oldRow[k]), to: show(newRow[k]) }));
}

export default async function ActivityLogPage({ searchParams }: PageProps<"/pengaturan/log-aktivitas">) {
  await requireRole("super_admin");
  const sp = await searchParams;
  const f = {
    tabel: one(sp.tabel) ?? "",
    aksi: one(sp.aksi) ?? "",
    user: one(sp.user) ?? "",
    dari: one(sp.dari) ?? "",
    sampai: one(sp.sampai) ?? "",
  };
  const page = Math.min(Math.max(Number.parseInt(one(sp.hal) ?? "1", 10) || 1, 1), 10_000);
  const errors: string[] = [];
  if (f.tabel && !(f.tabel in TABLE_LABEL)) errors.push("Tabel tidak dikenal.");
  if (f.aksi && !(f.aksi in ACTIONS)) errors.push("Aksi tidak dikenal.");
  if (f.user && f.user !== "sistem" && !isUuid(f.user)) errors.push("Pengguna tidak valid.");
  if (f.dari && !isIsoDate(f.dari)) errors.push("Tanggal mulai tidak valid.");
  if (f.sampai && !isIsoDate(f.sampai)) errors.push("Tanggal akhir tidak valid.");

  const supabase = await createClient();
  let query = supabase
    .from("activity_logs")
    .select("id, user_id, action, table_name, record_id, old_data, new_data, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (errors.length === 0) {
    if (f.tabel) query = query.eq("table_name", f.tabel);
    if (f.aksi) query = query.eq("action", f.aksi);
    if (f.user === "sistem") query = query.is("user_id", null);
    else if (f.user) query = query.eq("user_id", f.user);
    if (f.dari) query = query.gte("created_at", jakartaDayRange(f.dari).from);
    if (f.sampai) query = query.lt("created_at", jakartaDayRange(f.sampai).to);
  }
  const [logs, users] = await Promise.all([
    query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase.from("profiles").select("id, full_name").order("full_name"),
  ]);
  if (logs.error || users.error) throw new Error("Gagal memuat log aktivitas.");
  const userName = new Map((users.data ?? []).map((u) => [u.id, u.full_name]));
  const total = logs.count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const pageHref = (p: number) => {
    const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
    if (p > 1) q.set("hal", String(p));
    const s = q.toString();
    return `/pengaturan/log-aktivitas${s ? `?${s}` : ""}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Log Aktivitas" stats={<StatNumber value={total.toLocaleString("id-ID")} label="Catatan sesuai filter" />} />

      <Card>
        {/* Plain GET form: works without JavaScript, filters live in the URL. */}
        <form method="get" action="/pengaturan/log-aktivitas" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
          <Field label="Tabel" htmlFor="l-tabel">
            <Select id="l-tabel" name="tabel" defaultValue={f.tabel}>
              <option value="">Semua tabel</option>
              {Object.entries(TABLE_LABEL)
                .sort((a, b) => a[1].localeCompare(b[1], "id"))
                .map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="Aksi" htmlFor="l-aksi">
            <Select id="l-aksi" name="aksi" defaultValue={f.aksi}>
              <option value="">Semua aksi</option>
              {Object.entries(ACTIONS).map(([v, a]) => (
                <option key={v} value={v}>
                  {a.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Pengguna" htmlFor="l-user">
            <Select id="l-user" name="user" defaultValue={f.user}>
              <option value="">Semua pengguna</option>
              <option value="sistem">Sistem</option>
              {(users.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Dari tanggal" htmlFor="l-dari">
            <Input id="l-dari" name="dari" type="date" defaultValue={f.dari} />
          </Field>
          <Field label="Sampai tanggal" htmlFor="l-sampai">
            <Input id="l-sampai" name="sampai" type="date" defaultValue={f.sampai} />
          </Field>
          <div className="flex gap-2">
            <button type="submit" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-chip bg-surface-dark px-5 text-sm font-semibold text-white hover:bg-black">
              Terapkan
            </button>
            <Link href="/pengaturan/log-aktivitas" className="inline-flex min-h-11 items-center justify-center rounded-chip bg-bg px-4 text-sm font-semibold hover:bg-line">
              Hapus filter
            </Link>
          </div>
        </form>
      </Card>

      {errors.length > 0 && <FormMessage tone="error">{errors.join(" ")} Filter diabaikan.</FormMessage>}

      {(logs.data ?? []).length === 0 ? (
        <EmptyState icon={<History className="size-5" aria-hidden />} title="Tidak ada catatan" description="Ubah filter untuk melihat catatan lain." />
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Daftar log aktivitas">
          {(logs.data ?? []).map((l) => {
            const oldRow = l.old_data as Json;
            const newRow = l.new_data as Json;
            const act = ACTIONS[l.action] ?? { label: l.action, tone: "neutral" as const };
            const diff = l.action === "UPDATE" ? changes(oldRow, newRow) : [];
            const name = recordName(newRow ?? oldRow);
            return (
              <li key={l.id} className="rounded-[18px] bg-surface px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <StatusDot tone={act.tone} label={act.label} className="font-semibold" />
                  <span className="font-semibold">{TABLE_LABEL[l.table_name] ?? l.table_name}</span>
                  {name && <span className="min-w-0 truncate text-muted">{name}</span>}
                  <span className="ml-auto text-xs text-muted tabular-nums">{formatDateTime(l.created_at)} WIB</span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Oleh <span className="font-semibold text-ink">{l.user_id ? (userName.get(l.user_id) ?? "Akun terhapus") : "Sistem"}</span>
                  {l.record_id ? ` · ID ${l.record_id}` : ""}
                </p>
                {l.table_name === "corrections" && newRow && (
                  <p className="mt-2 rounded-[12px] bg-bg px-3 py-2 text-xs">
                    <span className="font-semibold">
                      {CORRECTION_ACTION_LABEL[newRow.action as keyof typeof CORRECTION_ACTION_LABEL] ?? String(newRow.action)}{" "}
                      {(CORRECTION_TABLE_LABEL[String(newRow.table_name)] ?? String(newRow.table_name)).toLowerCase()}
                    </span>
                    {typeof newRow.amount_delta === "number" || typeof newRow.amount_delta === "string"
                      ? ` · selisih ${formatRupiah(Number(newRow.amount_delta))}`
                      : ""}
                    {" · alasan: "}
                    <span className="italic">{String(newRow.reason ?? "")}</span>
                  </p>
                )}
                {diff.length > 0 && (
                  <details className="mt-2 text-xs">
                    <summary className="flex min-h-11 cursor-pointer select-none items-center font-semibold">
                      {diff.length} kolom berubah: {diff.map((d) => d.key).join(", ")}
                    </summary>
                    <dl className="mt-2 grid gap-1">
                      {diff.map((d) => (
                        <div key={d.key} className="grid gap-x-3 rounded-[12px] bg-bg px-3 py-2 sm:grid-cols-[10rem_1fr]">
                          <dt className="font-semibold">{d.key}</dt>
                          <dd className="break-all">
                            <span className="text-danger line-through">{d.from}</span> <span aria-hidden>→</span>
                            <span className="sr-only">menjadi</span> <span className="text-ok">{d.to}</span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <nav aria-label="Halaman log" className="flex items-center justify-between gap-3">
        <PageLink href={page > 1 ? pageHref(page - 1) : null} label="Sebelumnya" icon={<ChevronLeft className="size-4" aria-hidden />} />
        <span className="text-sm text-muted">
          Halaman {Math.min(page, pages)} dari {pages}
        </span>
        <PageLink href={page < pages ? pageHref(page + 1) : null} label="Berikutnya" icon={<ChevronRight className="size-4" aria-hidden />} after />
      </nav>
    </div>
  );
}

function PageLink({ href, label, icon, after }: { href: string | null; label: string; icon: React.ReactNode; after?: boolean }) {
  const cls = "inline-flex min-h-11 items-center gap-1.5 rounded-chip px-4 text-sm font-semibold";
  if (!href)
    return (
      <span aria-disabled="true" className={cx(cls, "bg-surface/60 text-muted")}>
        {!after && icon}
        {label}
        {after && icon}
      </span>
    );
  return (
    <Link href={href} className={cx(cls, "bg-surface hover:bg-white/70")}>
      {!after && icon}
      {label}
      {after && icon}
    </Link>
  );
}
