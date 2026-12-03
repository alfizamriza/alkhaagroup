import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { RentSettingsForm } from "./rent-settings-form";

export const metadata: Metadata = { title: "Pengaturan Tagihan Kost · Alkhaa Group" };

export default async function RentSettingsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").select("value").eq("key", "rent_due_days").maybeSingle();
  if (error) throw new Error("Gagal memuat pengaturan tagihan.");
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan" label="Pengaturan" />
      <PageHeader title="Tagihan Kost" />
      <RentSettingsForm dueDays={data?.value == null ? "5" : String(data.value)} />
    </div>
  );
}
