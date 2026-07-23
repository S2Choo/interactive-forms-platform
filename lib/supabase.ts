/**
 * Server-side Supabase client (service role — bypasses RLS by design; RLS is
 * deny-all so nothing else can reach the tables). NEVER import in client code.
 */
import "server-only";
import { createClient, SupabaseClient } from "@supabase/supabase-js";

let _admin: SupabaseClient | null = null;

export function supabaseAdmin(): SupabaseClient {
  if (_admin) return _admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase env vars missing (see .env.example)");
  _admin = createClient(url, key, { auth: { persistSession: false } });
  return _admin;
}

export const PDF_BUCKET = "submission-pdfs";

export interface ClientRow {
  id: string;
  slug: string;
  name: string;
  notification_emails: string[];
  attach_pdf: boolean;
  retention_days: number;
  active: boolean;
}

export async function getClientBySlug(slug: string): Promise<ClientRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("clients")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return (data as ClientRow) ?? null;
}
