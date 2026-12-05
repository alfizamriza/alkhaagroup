import { NextResponse, type NextRequest } from "next/server";
import { canAccess, isPublicPath, ROLE_HOME } from "@/lib/auth/roles";
import { createProxyClient } from "@/lib/supabase/proxy";

// Optimistic routing checks. Real enforcement: requireRole() on the server and RLS in the database.
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const { supabase, getResponse } = createProxyClient(request);

  // getClaims() verifies the JWT and refreshes the session if needed. Never trust getSession() here.
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;

  // Redirect while keeping any refreshed auth cookies.
  const redirectTo = (path: string) => {
    const res = NextResponse.redirect(new URL(path, request.url));
    const base = getResponse();
    base.cookies.getAll().forEach((c) => res.cookies.set(c));
    const cacheControl = base.headers.get("cache-control");
    if (cacheControl) res.headers.set("cache-control", cacheControl);
    return res;
  };

  if (!userId) {
    if (isPublicPath(pathname)) return getResponse();
    const loginPath =
      pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(pathname + search)}`;
    return redirectTo(loginPath);
  }

  if (pathname.startsWith("/api") || pathname.startsWith("/booking") || pathname === "/kamar") return getResponse();

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .maybeSingle();

  // Inactive or profile-less accounts: end the session and show the reason on /login.
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    if (pathname === "/login") return getResponse();
    return redirectTo(`/login?error=${profile ? "nonaktif" : "tanpa-profil"}`);
  }

  if (pathname === "/" || pathname === "/login") return redirectTo(ROLE_HOME[profile.role]);
  if (!canAccess(profile.role, pathname)) return redirectTo(ROLE_HOME[profile.role]);

  return getResponse();
}

export const config = {
  matcher: [
    // Everything except Next internals and static files.
    // sw.js and offline.html are public PWA files (offline page only, no data). .glb: 3D models of /kamar.
    "/((?!_next/static|_next/image|favicon.ico|sw\.js|offline\.html|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest|glb)$).*)",
  ],
};
