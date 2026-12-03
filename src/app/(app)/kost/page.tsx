import { BedDouble } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { StatusDot, type StatusTone } from "@/components/ui/status-dot";
import { requireRole } from "@/lib/auth/session";
import { cx } from "@/lib/cx";
import { ROOM_STATUS, type RoomStatus } from "@/lib/kost";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Kost · Alkhaa Group" };

type MapRoom = {
  id: string;
  number: string;
  floor: number;
  status: RoomStatus;
  tenantName: string | null;
  overdue: boolean;
};

function toneOf(r: MapRoom): { tone: StatusTone; label: string } {
  if (r.status === "terisi" && r.overdue) return { tone: "warn", label: "Terisi, ada tagihan telat" };
  return ROOM_STATUS[r.status];
}

export default async function KostPage() {
  const profile = await requireRole("super_admin", "admin_kost");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_room_map")
    .select("id, room_number, floor, sort_order, status, tenant_name, has_overdue")
    .order("floor", { ascending: false })
    .order("sort_order")
    .order("room_number");
  if (error) throw new Error("Gagal memuat denah kamar.");

  const rooms: MapRoom[] = (data ?? [])
    .filter((r) => r.id && r.room_number && r.status)
    .map((r) => ({
      id: r.id!,
      number: r.room_number!,
      floor: r.floor ?? 1,
      status: r.status!,
      tenantName: r.tenant_name,
      overdue: !!r.has_overdue,
    }));
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => b - a);
  const count = (s: RoomStatus) => rooms.filter((r) => r.status === s).length;
  const overdue = rooms.filter((r) => r.status === "terisi" && r.overdue).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Kost"
        stats={
          rooms.length > 0 && (
            <>
              <StatNumber value={String(count("terisi"))} label="Terisi" tone="ok" />
              <StatNumber value={String(count("kosong"))} label="Kosong" tone="neutral" />
              <StatNumber value={String(count("perbaikan"))} label="Perbaikan" tone="danger" />
              <StatNumber value={String(overdue)} label="Tagihan telat" tone="warn" />
            </>
          )
        }
      />

      {rooms.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BedDouble className="size-6" aria-hidden />}
            title="Belum ada kamar aktif"
            description={profile.role === "super_admin" ? "Tambahkan kamar di Pengaturan, Kamar." : "Hubungi pemilik untuk menambahkan kamar."}
          />
          {profile.role === "super_admin" && (
            <Link href="/pengaturan/kamar" className="mt-3 block text-center text-sm font-semibold underline-offset-2 hover:underline">
              Buka pengaturan kamar
            </Link>
          )}
        </Card>
      ) : (
        <Card className="flex flex-col gap-5 p-3 sm:p-5">
          <div className="flex flex-wrap gap-x-4 gap-y-2 px-1 text-muted" aria-label="Keterangan warna">
            <StatusDot tone="ok" label="Terisi" className="text-xs" />
            <StatusDot tone="neutral" label="Kosong" className="text-xs" />
            <StatusDot tone="danger" label="Perbaikan" className="text-xs" />
            <StatusDot tone="warn" label="Tagihan telat" className="text-xs" />
          </div>
          {floors.map((floor) => (
            <section key={floor} aria-labelledby={`lantai-${floor}`} className="flex flex-col gap-2">
              <h2 id={`lantai-${floor}`} className="px-1 text-sm font-semibold">
                Lantai {floor}
              </h2>
              <ul className="grid grid-cols-5 gap-1.5 sm:gap-3">
                {rooms
                  .filter((r) => r.floor === floor)
                  .map((r) => {
                    const s = toneOf(r);
                    return (
                      <li key={r.id} className="min-w-0">
                        <Link
                          href={`/kost/kamar/${r.id}`}
                          aria-label={`Kamar ${r.number}, ${s.label}${r.tenantName ? `, ${r.tenantName}` : ""}`}
                          className={cx(
                            "flex min-h-16 flex-col justify-between gap-1 rounded-[14px] p-2 transition-colors sm:min-h-24 sm:rounded-[18px] sm:p-3",
                            s.tone === "warn" ? "bg-accent text-accent-ink" : "bg-bg hover:bg-line",
                            r.status === "perbaikan" && "opacity-80",
                          )}
                        >
                          <span className="flex items-center justify-between gap-1">
                            <span className="truncate text-sm font-bold leading-none sm:text-lg">{r.number}</span>
                            <span
                              aria-hidden
                              className={cx(
                                "size-2.5 shrink-0 rounded-full",
                                { ok: "bg-ok", warn: "bg-warn", danger: "bg-danger", neutral: "bg-neutral" }[s.tone],
                              )}
                            />
                          </span>
                          <span className={cx("block truncate text-[11px] leading-tight sm:text-xs", s.tone === "warn" ? "" : "text-muted")}>
                            {r.tenantName ?? (r.status === "perbaikan" ? "Perbaikan" : "Kosong")}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
              </ul>
            </section>
          ))}
        </Card>
      )}
    </div>
  );
}
