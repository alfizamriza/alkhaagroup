import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";
import type { Database } from "@/types/database";
import { getSupabasePublicEnv } from "./env";

// Supabase client for Server Components, Server Actions and Route Handlers.
// Acts as the logged-in user (session from cookies); access is enforced by RLS.
// With cacheComponents enabled, call this inside a <Suspense> boundary.
export async function createClient() {
  // supabase-js reads Date.now() while initializing the session; defer to request time
  // so Cache Components does not hit it during prerendering.
  await connection();
  const { url, publishableKey } = getSupabasePublicEnv();
  const cookieStore = await cookies();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // Session refresh is handled by the proxy (Tahap 1).
        }
      },
    },
  });
}
