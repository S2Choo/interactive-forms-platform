/**
 * Auth helpers — Supabase Auth (cookie sessions via @supabase/ssr) + the
 * app_users role/tenant mapping table.
 *
 * Roles: 'operator' (Gavin — full admin) | 'client_user' (client employee —
 * tenant-scoped dashboard). All role checks happen server-side; every
 * dashboard query is scoped to the profile's client_id.
 */
import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseAdmin } from "./supabase";

export interface Profile {
  id: string;
  email: string;
  role: "operator" | "client_user";
  client_id: string | null;
  active: boolean;
}

/** Supabase client bound to the request's auth cookies (anon key — session only). */
export async function supabaseFromCookies() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => cookieStore.getAll(),
        setAll: (cookiesToSet) => {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a Server Component — middleware refreshes sessions.
          }
        },
      },
    },
  );
}

/** Authenticated user's profile, or null. */
export async function getProfile(): Promise<Profile | null> {
  try {
    const supa = await supabaseFromCookies();
    const { data: { user } } = await supa.auth.getUser();
    if (!user) return null;
    const { data } = await supabaseAdmin()
      .from("app_users")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    const profile = data as Profile | null;
    return profile?.active ? profile : null;
  } catch {
    return null;
  }
}

export async function requireOperator(): Promise<Profile | null> {
  const p = await getProfile();
  return p?.role === "operator" ? p : null;
}

export async function requireClientUser(): Promise<Profile | null> {
  const p = await getProfile();
  return p?.role === "client_user" && p.client_id ? p : null;
}
