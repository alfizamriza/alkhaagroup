import type { Metadata } from "next";
import { BackLink } from "@/components/master/back-link";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BookingSettingsForm, type BookingSettings } from "./booking-form";

export const metadata: Metadata = { title: "Pengaturan Booking · Alkhaa Group" };

const KEYS = ["open_time", "close_time", "slot_minutes", "booking_max_days_ahead"] as const;

export default async function BookingSettingsPage() {
  await requireRole("super_admin");
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_settings").select("key, value").in("key", [...KEYS]);
  if (error) throw new Error("Gagal memuat pengaturan booking.");
  const get = (k: (typeof KEYS)[number]) => {
    const v = data?.find((r) => r.key === k)?.value;
    return v == null ? "" : String(v);
  };
  const settings: BookingSettings = {
    openTime: get("open_time"),
    closeTime: get("close_time"),
    slotMinutes: get("slot_minutes"),
    maxDaysAhead: get("booking_max_days_ahead"),
  };
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pengaturan" label="Pengaturan" />
      <PageHeader title="Pengaturan Booking" />
      <BookingSettingsForm settings={settings} />
    </div>
  );
}
