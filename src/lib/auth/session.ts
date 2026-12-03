import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { ROLE_HOME, type Role } from "./roles";

export type CurrentProfile = {
  id: string;
  fullName: string;
  role: Role;
  email: string | null;
};

/**
 * The logged-in, active user's profile, or null.
 * Verifies the session with getClaims() (JWT signature check), never getSession().
 * Cached per request.
 */
export const getCurrentProfile = cache(async (): Promise<CurrentProfile | null> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", claims.sub)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  return {
    id: profile.id,
    fullName: profile.full_name,
    role: profile.role,
    email: typeof claims.email === "string" ? claims.email : null,
  };
});

/**
 * Guard for layouts, pages and Server Actions. Redirects to /login when not logged in
 * (or inactive), and to the role's home when the role is not allowed.
 * Pass no roles to only require an active login.
 */
export async function requireRole(...roles: Role[]): Promise<CurrentProfile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (roles.length > 0 && !roles.includes(profile.role)) redirect(ROLE_HOME[profile.role]);
  return profile;
}
