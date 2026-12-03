"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { safeNextPath } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export type LoginState = {
  error?: string;
  fieldErrors?: { email?: string; password?: string };
  email?: string;
};

const loginSchema = z.object({
  email: z.email({ error: "Format email tidak valid." }),
  password: z.string().min(1, { error: "Password wajib diisi." }),
  next: z.string().optional(),
});

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
    next: String(formData.get("next") ?? "") || undefined,
  });
  const email = String(formData.get("email") ?? "");

  if (!parsed.success) {
    const f = z.flattenError(parsed.error).fieldErrors;
    return { email, fieldErrors: { email: f.email?.[0], password: f.password?.[0] } };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    // Banned = deactivated account (ban is applied on deactivation).
    if (error?.code === "user_banned") {
      return { email, error: "Akun Anda dinonaktifkan. Hubungi Super Admin." };
    }
    return { email, error: "Email atau password salah." };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return {
      email,
      error: profile
        ? "Akun Anda dinonaktifkan. Hubungi Super Admin."
        : "Akun belum memiliki profil. Hubungi Super Admin.",
    };
  }

  redirect(safeNextPath(parsed.data.next, profile.role));
}
