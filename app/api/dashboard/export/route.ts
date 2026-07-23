/**
 * CSV export of the signed-in client user's submissions (tenant-scoped).
 * Sensitive fields are decrypted for the export — the client owns this data;
 * the file is generated on demand and never stored.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireClientUser } from "@/lib/auth";
import { decryptAnswers } from "@/lib/crypto";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

function csvEscape(v: unknown): string {
  const s = Array.isArray(v) ? v.join("; ") : v === undefined || v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest) {
  const user = await requireClientUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q") ?? "";
  const from = req.nextUrl.searchParams.get("from") ?? "";
  const to = req.nextUrl.searchParams.get("to") ?? "";

  const db = supabaseAdmin();
  let query = db
    .from("submissions")
    .select("id, form_id, submitter_name, submitter_email, answers, created_at")
    .eq("client_id", user.client_id!) // tenant scope
    .order("created_at", { ascending: false })
    .limit(5000);
  if (q) query = query.or(`submitter_name.ilike.%${q}%,submitter_email.ilike.%${q}%`);
  if (from) query = query.gte("created_at", from);
  if (to) query = query.lte("created_at", `${to}T23:59:59`);

  const { data: rows, error } = await query;
  if (error) return NextResponse.json({ error: "Export failed" }, { status: 500 });

  // Union of answer keys across rows -> stable column order
  const keys: string[] = [];
  const decrypted = (rows ?? []).map((r) => {
    const a = decryptAnswers(r.answers as Record<string, unknown>);
    for (const k of Object.keys(a)) if (!keys.includes(k)) keys.push(k);
    return { ...r, answers: a };
  });

  const header = ["submission_id", "submitted_at", "form_id", ...keys];
  const lines = [header.join(",")];
  for (const r of decrypted) {
    lines.push(
      [
        r.id,
        new Date(r.created_at).toISOString(),
        r.form_id,
        ...keys.map((k) => csvEscape((r.answers as Record<string, unknown>)[k])),
      ].join(","),
    );
  }

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="submissions-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
