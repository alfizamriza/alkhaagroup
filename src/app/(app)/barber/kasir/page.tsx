import type { Metadata } from "next";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Kasir · Alkhaa Group" };

export default async function KasirPage() {
  await requireRole("super_admin", "kasir_barber");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Kasir" />
      <ComingSoon
        stage="Tahap 3"
        description="Input transaksi cukur, transaksi hari ini, booking, dan pengeluaran barber."
      />
    </div>
  );
}
