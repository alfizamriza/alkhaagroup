"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Role } from "@/lib/auth/roles";
import { requireRole } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createAccountSchema, passwordSchema, roleSchema, userIdSchema } from "./schemas";

// Secret key (admin client) is used ONLY for Auth admin calls: createUser, password, ban.
// profiles is written with the Super Admin's own session, so RLS applies and
// activity_logs records who made the change (auth.uid()).

export type ActionState = {
  ok?: boolean;
  message?: string;
  fieldErrors?: Record<string, string | undefined>;
};

const BAN_FOREVER = "876000h"; // ~100 years; "none" lifts the ban.
const PATH = "/pengaturan/akun";

function firstErrors(error: z.ZodError): Record<string, string | undefined> {
  const f = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  return Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v?.[0]]));
}

export async function createAccount(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole("super_admin");

  const parsed = createAccountSchema.safeParse({
    fullName: formData.get("fullName"),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    role: formData.get("role"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { fieldErrors: firstErrors(parsed.error) };
  const { fullName, email, role, password } = parsed.data;

  const admin = createAdminClient();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !created.user) {
    if (createError?.code === "email_exists") {
      return { fieldErrors: { email: "Email sudah terdaftar." } };
    }
    if (createError?.code === "weak_password") {
      return { fieldErrors: { password: "Password terlalu lemah." } };
    }
    return { message: "Gagal membuat akun. Coba lagi." };
  }

  const supabase = await createClient();
  const { error: profileError } = await supabase
    .from("profiles")
    .insert({ id: created.user.id, full_name: fullName, role: role as Role });

  if (profileError) {
    // Roll back so there is no login without a profile.
    await admin.auth.admin.deleteUser(created.user.id);
    return { message: "Gagal menyimpan profil akun. Akun tidak dibuat." };
  }

  revalidatePath(PATH);
  return { ok: true, message: `Akun ${fullName} berhasil dibuat.` };
}

export async function updateRole(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole("super_admin");

  const id = userIdSchema.safeParse(formData.get("id"));
  const role = roleSchema.safeParse(formData.get("role"));
  if (!id.success) return { message: "Akun tidak valid." };
  if (!role.success) return { fieldErrors: { role: "Role tidak valid." } };
  if (id.data === me.id) return { message: "Anda tidak bisa mengubah role akun sendiri." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .update({ role: role.data as Role })
    .eq("id", id.data)
    .select("id");
  if (error || !data?.length) return { message: "Gagal mengubah role." };

  revalidatePath(PATH);
  return { ok: true, message: "Role berhasil diubah." };
}

export async function setActive(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const me = await requireRole("super_admin");

  const id = userIdSchema.safeParse(formData.get("id"));
  const active = formData.get("active") === "true";
  if (!id.success) return { message: "Akun tidak valid." };
  if (id.data === me.id && !active) return { message: "Anda tidak bisa menonaktifkan akun sendiri." };

  const supabase = await createClient();
  const admin = createAdminClient();

  if (!active) {
    // Profile first: app_role() turns null immediately, so RLS blocks all data even before the ban.
    const { data, error } = await supabase
      .from("profiles")
      .update({ is_active: false })
      .eq("id", id.data)
      .select("id");
    if (error || !data?.length) return { message: "Gagal menonaktifkan akun." };

    const { error: banError } = await admin.auth.admin.updateUserById(id.data, {
      ban_duration: BAN_FOREVER,
    });
    revalidatePath(PATH);
    if (banError) {
      return { message: "Akun dinonaktifkan, tetapi blokir login gagal. Coba nonaktifkan lagi." };
    }
    return { ok: true, message: "Akun dinonaktifkan." };
  }

  const { error: unbanError } = await admin.auth.admin.updateUserById(id.data, {
    ban_duration: "none",
  });
  if (unbanError) return { message: "Gagal membuka blokir login." };

  const { data, error } = await supabase
    .from("profiles")
    .update({ is_active: true })
    .eq("id", id.data)
    .select("id");
  revalidatePath(PATH);
  if (error || !data?.length) return { message: "Blokir dibuka, tetapi gagal mengaktifkan profil." };
  return { ok: true, message: "Akun diaktifkan kembali." };
}

export async function resetPassword(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireRole("super_admin");

  const id = userIdSchema.safeParse(formData.get("id"));
  if (!id.success) return { message: "Akun tidak valid." };
  const password = passwordSchema.safeParse(formData.get("password"));
  if (!password.success) return { fieldErrors: { password: password.error.issues[0]?.message } };

  const { error } = await createAdminClient().auth.admin.updateUserById(id.data, {
    password: password.data,
  });
  if (error) {
    if (error.code === "weak_password") return { fieldErrors: { password: "Password terlalu lemah." } };
    return { message: "Gagal mengubah password." };
  }
  return { ok: true, message: "Password berhasil diubah. Beri tahu pengguna password barunya." };
}
