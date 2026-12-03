import type { Metadata } from "next";
import { ExpensesScreen } from "@/components/expenses/expenses-screen";
import { requireRole } from "@/lib/auth/session";
import { KostTabs } from "../kost-tabs";

export const metadata: Metadata = { title: "Pengeluaran Kost · Alkhaa Group" };

export default async function KostExpensesPage({ searchParams }: PageProps<"/kost/pengeluaran">) {
  const profile = await requireRole("super_admin", "admin_kost");
  const sp = await searchParams;
  return <ExpensesScreen business="kost" profile={profile} bulan={sp.bulan} tabs={<KostTabs current="/kost/pengeluaran" />} />;
}
