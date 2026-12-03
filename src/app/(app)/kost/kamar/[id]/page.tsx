import { ChevronLeft, History, UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card, SectionTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusDot } from "@/components/ui/status-dot";
import { requireRole } from "@/lib/auth/session";
import { formatDate, formatRupiah, todayJakarta } from "@/lib/format";
import { PERIOD_LABEL, ROOM_STATUS } from "@/lib/kost";
import { createClient } from "@/lib/supabase/server";
import { loadTenantDocs, toTenantRow } from "../../data";
import { AddTenant } from "../../add-tenant";
import { TenantDocs } from "../../tenant-docs";
import { TenantPanel } from "../../tenant-panel";

export const metadata: Metadata = { title: "Kamar · Alkhaa Group" };

const d = (iso: string) => formatDate(`${iso}T12:00:00+07:00`);

export default async function RoomPage({ params, searchParams }: PageProps<"/kost/kamar/[id]">) {
  const profile = await requireRole("super_admin", "admin_kost");
  const { id } = await params;
  const added = (await searchParams).baru === "1";
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [roomRes, tenantsRes] = await Promise.all([
    supabase
      .from("rooms")
      .select("id, room_number, floor, status, price, price_period, is_active, room_types(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("tenants")
      .select("id, room_id, full_name, phone, start_date, end_date, deposit, status, notes")
      .eq("room_id", id)
      .order("start_date", { ascending: false }),
  ]);
  if (roomRes.error || tenantsRes.error) throw new Error("Gagal memuat data kamar.");
  const room = roomRes.data;
  if (!room) notFound();

  const tenants = (tenantsRes.data ?? []).map(toTenantRow);
  const active = tenants.find((t) => t.status === "aktif") ?? null;
  const past = tenants.filter((t) => t.status === "selesai");
  const docs = active ? await loadTenantDocs(active.id) : [];
  const today = todayJakarta();
  const st = ROOM_STATUS[room.status];
  const typeName = (room.room_types as { name: string } | null)?.name;
  const canAdd = !active && room.is_active && room.status === "kosong";

  return (
    <div className="flex flex-col gap-6">
      <Link href="/kost" className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-muted hover:text-ink">
        <ChevronLeft className="size-4" aria-hidden /> Denah kamar
      </Link>
      <PageHeader
        title={`Kamar ${room.room_number}`}
        eyebrow={<StatusDot tone={st.tone} label={room.is_active ? st.label : "Nonaktif"} />}
      />
      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted">Lantai</dt>
            <dd className="font-medium">{room.floor}</dd>
          </div>
          <div>
            <dt className="text-muted">Tipe</dt>
            <dd className="font-medium">{typeName ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-muted">Harga</dt>
            <dd className="font-medium tabular-nums">{formatRupiah(room.price)}</dd>
          </div>
          <div>
            <dt className="text-muted">Periode</dt>
            <dd className="font-medium">{PERIOD_LABEL[room.price_period]}</dd>
          </div>
        </dl>
      </Card>

      {active ? (
        <>
          <TenantPanel tenant={active} today={today} initialNotice={added ? `${active.fullName} ditambahkan. Kamar kini terisi.` : undefined} />
          <TenantDocs tenantId={active.id} docs={docs} canDelete={profile.role === "super_admin"} />
        </>
      ) : (
        <Card className="flex flex-col gap-3">
          <SectionTitle>Penghuni</SectionTitle>
          <EmptyState
            icon={<UserPlus className="size-6" aria-hidden />}
            title="Kamar belum berpenghuni"
            description={
              canAdd
                ? "Tambahkan penghuni baru. Status kamar otomatis menjadi terisi."
                : room.status === "perbaikan"
                  ? "Kamar sedang perbaikan. Ubah status di Pengaturan, Kamar, sebelum menambah penghuni."
                  : "Kamar nonaktif."
            }
          />
          {canAdd && <AddTenant roomId={room.id} roomNumber={room.room_number} today={today} />}
        </Card>
      )}

      <Card>
        <SectionTitle subtitle={`${past.length} penghuni`}>Riwayat penghuni</SectionTitle>
        {past.length === 0 ? (
          <EmptyState icon={<History className="size-6" aria-hidden />} title="Belum ada penghuni lama" />
        ) : (
          <ul className="flex flex-col gap-2">
            {past.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/kost/penghuni/${t.id}`}
                  className="flex min-h-14 items-center justify-between gap-3 rounded-[18px] bg-bg px-4 py-3 hover:bg-line"
                >
                  <span className="min-w-0 truncate font-semibold">{t.fullName}</span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {d(t.startDate)} - {t.endDate ? d(t.endDate) : "-"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
