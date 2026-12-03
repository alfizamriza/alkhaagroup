import type { Metadata } from "next";
import { ExpensesScreen } from "@/components/expenses/expenses-screen";
import { requireRole } from "@/lib/auth/session";
import { BarberTabs } from "../barber-tabs";

export const metadata: Metadata = { title: "Pengeluaran Barber · Alkhaa Group" };

export default async function ExpensesPage({ searchParams }: PageProps<"/barber/pengeluaran">) {
  const profile = await requireRole("super_admin", "kasir_barber");
  const sp = await searchParams;
  return (
    <ExpensesScreen
      business="barber"
      profile={profile}
      bulan={sp.bulan}
      tabs={<BarberTabs role={profile.role} current="/barber/pengeluaran" />}
    />
  );
}
