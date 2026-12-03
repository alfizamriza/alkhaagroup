import type { Metadata } from "next";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageHeader } from "@/components/ui/page-header";
import { requireRole } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Kost · Alkhaa Group" };

export default async function KostPage() {
  await requireRole("super_admin", "admin_kost");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Kost" />
      <ComingSoon
        stage="Tahap 4"
        description="Penghuni, tagihan, pembayaran, dokumen, dan pengeluaran kost."
      />
    </div>
  );
}
