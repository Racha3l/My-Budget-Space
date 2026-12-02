import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { publicEnv, serverEnv } from "@/lib/env";

/** Supabase client acting as the signed-in user (reads go through RLS). */
export async function createClient() {
  const cookieStore = await cookies();
  // Supabase reads the clock to check the session, so this must run per
  // request rather than in a prerender.
  await io();
  return createServerClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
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
          // The proxy refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/**
 * Returns the signed-in user, or redirects to /login.
 * Every page and server action that touches budget data calls this.
 */
export async function requireUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  const email = data.user?.email?.toLowerCase();
  if (error || !data.user || email !== serverEnv.allowedEmail) {
    redirect("/login");
  }
  return { user: data.user, supabase };
}
