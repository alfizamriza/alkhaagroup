import type { Metadata } from "next";
import type { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AccountsView, type Account } from "./accounts-view";

export const metadata: Metadata = { title: "Akun · Alkhaa Group" };

export default async function AccountsPage() {
  const me = await requireRole("super_admin");

  const supabase = await createClient();
  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, created_at")
    .order("created_at", { ascending: true });

  if (error) throw new Error("Gagal memuat daftar akun.");

  // profiles has no email column: read emails from Auth (server only, secret key).
  const { data: usersData, error: usersError } = await createAdminClient().auth.admin.listUsers({
    perPage: 1000,
  });
  const emailById = new Map((usersData?.users ?? []).map((u) => [u.id, u.email ?? null]));

  const accounts: Account[] = (profiles ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name,
    email: emailById.get(p.id) ?? null,
    role: p.role as Role,
    isActive: p.is_active,
  }));

  return (
    <AccountsView
      accounts={accounts}
      meId={me.id}
      configError={
        usersError
          ? "Email akun tidak bisa dimuat, dan buat akun, reset password, serta nonaktifkan tidak akan berhasil. Periksa SUPABASE_SECRET_KEY di server."
          : undefined
      }
    />
  );
}
