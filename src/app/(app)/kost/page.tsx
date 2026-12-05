import { BedDouble } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatNumber } from "@/components/ui/stat-number";
import { requireRole } from "@/lib/auth/session";
import type { MapRoom } from "@/lib/kost";
import { createClient } from "@/lib/supabase/server";
import { MapLegend, RoomMap2D } from "./room-map-2d";
import { KostPhotoStrip } from "@/components/kost/kost-photo-strip";
import { KostTabs } from "./kost-tabs";
import { RoomMapSwitch } from "./room-map-switch";

export const metadata: Metadata = { title: "Kost · Alkhaa Group" };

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
  const count = (s: MapRoom["status"]) => rooms.filter((r) => r.status === s).length;
  const overdue = rooms.filter((r) => r.status === "terisi" && r.overdue).length;

  return (
    <div className="flex flex-col gap-6">
      <KostTabs current="/kost" />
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

      <KostPhotoStrip />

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
          <MapLegend />
          <RoomMapSwitch rooms={rooms} map2d={<RoomMap2D rooms={rooms} />} />
        </Card>
      )}
    </div>
  );
}
