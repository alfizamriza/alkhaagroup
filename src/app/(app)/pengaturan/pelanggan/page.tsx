import type { Metadata } from "next";
import Link from "next/link";
import { BackLink } from "@/components/master/back-link";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { CrmSettingsForm } from "./crm-settings-form";

export const metadata: Metadata = { title: "Pengaturan Pelanggan · Alkhaa Group" };

export default async function CrmSettingsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").select("key, value").in("key", ["crm_winback_days", "crm_card_min_days", "crm_loyal_visits"]);
  if (error) throw new Error("Gagal memuat pengaturan pelanggan.");
  const v = (k: string, d: number) => String(data?.find((r) => r.key === k)?.value ?? d);
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan" label="Pengaturan" />
      <PageHeader title="Pelanggan" />
      <CrmSettingsForm winbackDays={v("crm_winback_days", 30)} cardMinDays={v("crm_card_min_days", 21)} loyalVisits={v("crm_loyal_visits", 5)} />
      <p className="max-w-xl text-sm text-muted">
        Isi pesan pengingat diatur di{" "}
        <Link href="/pengaturan/template-pesan">
          <span className="font-semibold text-ink underline">Template Pesan</span>
        </Link>
        . Jeda antar pengingat untuk pelanggan yang sama minimal 14 hari (dikunci di database).
      </p>
    </div>
  );
}
