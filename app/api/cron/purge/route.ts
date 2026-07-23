/**
 * Retention purge — Vercel Cron (daily). Hard-deletes submissions (rows + PDFs
 * + tokens via FK cascade) older than each client's retention_days.
 * Protected by CRON_SECRET (Vercel sends it as a Bearer token).
 */
import { NextRequest, NextResponse } from "next/server";
import { PDF_BUCKET, supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = supabaseAdmin();
  const { data: clients, error } = await db.from("clients").select("id, slug, retention_days");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let deleted = 0;
  for (const c of clients ?? []) {
    const cutoff = new Date(Date.now() - c.retention_days * 24 * 60 * 60 * 1000).toISOString();
    const { data: old } = await db
      .from("submissions")
      .select("id, pdf_path")
      .eq("client_id", c.id)
      .lt("created_at", cutoff);
    if (!old?.length) continue;

    const paths = old.map((s) => s.pdf_path).filter(Boolean) as string[];
    if (paths.length) await db.storage.from(PDF_BUCKET).remove(paths);
    await db.from("submissions").delete().in("id", old.map((s) => s.id));
    deleted += old.length;
  }

  return NextResponse.json({ ok: true, deleted });
}
