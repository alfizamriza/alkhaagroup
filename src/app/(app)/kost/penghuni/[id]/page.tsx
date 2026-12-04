import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card, SectionTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { todayJakarta } from "@/lib/format";
import { PAYMENT_DAYS_BACK } from "@/lib/kost";
import { kostProofFolder } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { loadTenantDocs, toTenantRow } from "../../data";
import { loadInvoices, loadPayMethods } from "../../invoice-data";
import { InvoiceList } from "../../invoice-list";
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
  const today = todayJakarta();
  const [docs, invoices, methods] = await Promise.all([loadTenantDocs(tenant.id), loadInvoices({ tenantId: tenant.id }), loadPayMethods()]);
  const min = new Date(`${today}T12:00:00+07:00`);
  min.setUTCDate(min.getUTCDate() - PAYMENT_DAYS_BACK);
  const minDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(min);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={`/kost/kamar/${tenant.roomId}`}
        className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-muted hover:text-ink"
      >
        <ChevronLeft className="size-4" aria-hidden /> Kamar {roomNumber}
      </Link>
      <PageHeader title="Penghuni" />
      <TenantPanel tenant={tenant} today={today} roomLabel={`Kamar ${roomNumber}`} />
      <Card>
        <SectionTitle subtitle={`${invoices.length} tagihan`}>Tagihan</SectionTitle>
        <InvoiceList
          canCorrect={profile.role === "super_admin"}
          invoices={invoices}
          methods={methods}
          proofFolder={kostProofFolder(profile.id)}
          today={today}
          minDate={profile.role === "super_admin" ? undefined : minDate}
          showTenant={false}
        />
      </Card>
      <TenantDocs tenantId={tenant.id} docs={docs} canDelete={profile.role === "super_admin"} />
    </div>
  );
}
