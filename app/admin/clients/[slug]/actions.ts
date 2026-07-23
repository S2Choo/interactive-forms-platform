"use server";

/**
 * Admin server actions — every one re-verifies the operator role server-side
 * (never trust the client). Provisioning creates Supabase Auth users directly;
 * there is no public signup path anywhere in the app.
 */
import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { requireOperator } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

export interface ActionResult {
  ok: boolean;
  message: string;
  tempPassword?: string;
}

export async function updateClientSettings(slug: string, form: FormData): Promise<ActionResult> {
  if (!(await requireOperator())) return { ok: false, message: "Not authorized" };
  const db = supabaseAdmin();

  const emails = String(form.get("notification_emails") ?? "")
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
  const attachPdf = form.get("delivery_mode") === "pdf";
  const retention = Math.min(3650, Math.max(30, Number(form.get("retention_days") ?? 365)));
  const active = form.get("active") === "on";

  const { error } = await db
    .from("clients")
    .update({
      notification_emails: emails,
      attach_pdf: attachPdf,
      retention_days: retention,
      active,
      updated_at: new Date().toISOString(),
    })
    .eq("slug", slug);
  if (error) return { ok: false, message: `Save failed: ${error.message}` };
  revalidatePath(`/admin/clients/${slug}`);
  return { ok: true, message: "Settings saved." };
}

export async function provisionClientUser(slug: string, form: FormData): Promise<ActionResult> {
  if (!(await requireOperator())) return { ok: false, message: "Not authorized" };
  const db = supabaseAdmin();

  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, message: "Enter a valid email." };

  const { data: client } = await db.from("clients").select("id, name").eq("slug", slug).maybeSingle();
  if (!client) return { ok: false, message: "Client not found." };

  // Strong temp password, shown ONCE to the operator to hand to the employee.
  const tempPassword = crypto.randomBytes(9).toString("base64url") + "!2a";

  const { data: created, error: authErr } = await db.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
  });
  if (authErr || !created.user) return { ok: false, message: `Create failed: ${authErr?.message}` };

  const { error: mapErr } = await db.from("app_users").insert({
    id: created.user.id,
    email,
    role: "client_user",
    client_id: client.id,
  });
  if (mapErr) {
    await db.auth.admin.deleteUser(created.user.id); // don't leave orphaned auth users
    return { ok: false, message: `Mapping failed: ${mapErr.message}` };
  }

  revalidatePath(`/admin/clients/${slug}`);
  return { ok: true, message: `Account created for ${email}.`, tempPassword };
}

export async function setUserActive(slug: string, userId: string, active: boolean): Promise<ActionResult> {
  if (!(await requireOperator())) return { ok: false, message: "Not authorized" };
  const { error } = await supabaseAdmin().from("app_users").update({ active }).eq("id", userId);
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/admin/clients/${slug}`);
  return { ok: true, message: active ? "User re-activated." : "User deactivated." };
}
