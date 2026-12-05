// Role and route access map. Client-safe (no server imports).
// Single source of truth for the proxy, the sidebar and server guards.
// The database (RLS) is the real enforcement; this only decides routing and menus.
import type { Database } from "@/types/database";

export type Role = Database["public"]["Enums"]["user_role"];

export const ROLES: readonly Role[] = ["super_admin", "kasir_barber", "admin_kost"];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  kasir_barber: "Kasir Barber",
  admin_kost: "Admin Kost",
};

/** Landing page after login, and fallback when a role opens a page it may not use. */
export const ROLE_HOME: Record<Role, string> = {
  super_admin: "/dashboard",
  kasir_barber: "/barber/kasir",
  admin_kost: "/kost",
};

/** Path prefix -> roles allowed. First match wins; unlisted app paths are super_admin only. */
const ACCESS_RULES: { prefix: string; roles: readonly Role[] }[] = [
  // Every role has a dashboard; the page renders the part that belongs to the role.
  { prefix: "/dashboard", roles: ["super_admin", "kasir_barber", "admin_kost"] },
  { prefix: "/barber", roles: ["super_admin", "kasir_barber"] },
  { prefix: "/kost", roles: ["super_admin", "admin_kost"] },
  { prefix: "/keuangan", roles: ["super_admin"] },
  { prefix: "/laporan", roles: ["super_admin"] },
  { prefix: "/pengaturan", roles: ["super_admin"] },
];

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export function canAccess(role: Role, pathname: string): boolean {
  const rule = ACCESS_RULES.find((r) => matchesPrefix(pathname, r.prefix));
  return rule ? rule.roles.includes(role) : role === "super_admin";
}

/** Paths reachable without login. */
export function isPublicPath(pathname: string): boolean {
  return (
    matchesPrefix(pathname, "/login") ||
    matchesPrefix(pathname, "/booking") ||
    matchesPrefix(pathname, "/kamar") ||
    matchesPrefix(pathname, "/api")
  );
}

/** Only allow same-site relative redirects (blocks "//evil.com" and absolute URLs). */
export function safeNextPath(next: string | null | undefined, role: Role): string {
  if (
    next &&
    next.startsWith("/") &&
    !next.startsWith("//") &&
    !next.startsWith("/\\") &&
    !isPublicPath(next) &&
    canAccess(role, next.split("?")[0])
  ) {
    return next;
  }
  return ROLE_HOME[role];
}
