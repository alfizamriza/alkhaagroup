import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { todayJakarta } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { loadTenantDocs, toTenantRow } from "../../data";
import { TenantDocs } from "../../tenant-docs";
import { TenantPanel } from "../../tenant-panel";

export const metadata: Metadata = { title: "Penghuni · Alkhaa Group" };

export default async function TenantPage({ params }: PageProps<"/kost/penghuni/[id]">) {
  const profile = await requireRole("super_admin", "admin_kost");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tenants")
    .select("id, room_id, full_name, phone, start_date, end_date, deposit, status, notes, rooms(room_number)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Gagal memuat data penghuni.");
  if (!data) notFound();
  const tenant = toTenantRow(data);
  const roomNumber = (data.rooms as { room_number: string } | null)?.room_number ?? "-";
  const docs = await loadTenantDocs(tenant.id);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/kost/kamar/${tenant.roomId}`}
        className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-muted hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden /> Kamar {roomNumber}
      </Link>
      <PageHeader title="Penghuni" />
      <TenantPanel tenant={tenant} today={todayJakarta()} roomLabel={`Kamar ${roomNumber}`} />
      <TenantDocs tenantId={tenant.id} docs={docs} canDelete={profile.role === "super_admin"} />
    </div>
  );
}
