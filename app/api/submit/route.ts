/**
 * Submission endpoint — full pipeline:
 *   honeypot -> schema load -> validate -> encrypt sensitive -> store ->
 *   generate PDF -> upload (private bucket) -> secure token -> notify email
 *
 * Abuse controls: honeypot (silent discard), IP rate limiting (Upstash),
 * Turnstile verification — each degrades gracefully when unconfigured (dev).
 *
 * DEV MODE: if Supabase env vars are absent (local demo before accounts are
 * provisioned), validation still runs but storage/email are skipped.
 */
import { NextRequest, NextResponse } from "next/server";
import { allowSubmission, verifyTurnstile } from "@/lib/ratelimit";
import { buildSubmissionValidator, normalizeAnswers, sensitiveFieldIds } from "@/lib/schema";
import { loadFormSchema } from "@/lib/tenant";
import { encryptSensitive } from "@/lib/crypto";
import { generateSubmissionPdf } from "@/lib/pdf";
import { sendSubmissionNotification } from "@/lib/email";
import { createRawToken, hashToken, tokenExpiry, TOKEN_TTL_DAYS } from "@/lib/tokens";
import { getClientBySlug, PDF_BUCKET, supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const storageConfigured = () =>
  !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function POST(req: NextRequest) {
  let body: {
    clientSlug?: string;
    formId?: string;
    answers?: Record<string, unknown>;
    company_website?: string; // honeypot
    turnstileToken?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  // Honeypot: bots fill it, humans can't see it. Pretend success, store nothing.
  if (body.company_website) {
    return NextResponse.json({ ok: true });
  }

  // ---- abuse controls ----
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";
  if (!(await allowSubmission(ip))) {
    return NextResponse.json(
      { error: "Too many submissions from this connection. Please try again later." },
      { status: 429 },
    );
  }
  if (!(await verifyTurnstile(body.turnstileToken ?? "", ip === "unknown" ? undefined : ip))) {
    return NextResponse.json(
      { error: "Human verification failed. Please refresh the page and try again." },
      { status: 403 },
    );
  }

  const schema = body.clientSlug ? loadFormSchema(body.clientSlug) : null;
  if (!schema || schema.formId !== body.formId) {
    return NextResponse.json({ error: "Unknown form" }, { status: 404 });
  }

  // ---- validate ----
  const raw = (body.answers ?? {}) as Record<string, unknown>;
  const validator = buildSubmissionValidator(schema, raw);
  const parsed = validator.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const id = String(issue.path[0] ?? "");
      if (id && !fieldErrors[id]) fieldErrors[id] = issue.message;
    }
    return NextResponse.json(
      { error: "Please correct the highlighted fields.", fieldErrors },
      { status: 422 },
    );
  }
  const answers = normalizeAnswers(schema, parsed.data as Record<string, unknown>);

  if (!storageConfigured()) {
    console.warn("[submit] DEV MODE — Supabase not configured; submission not stored");
    return NextResponse.json({ ok: true, devNote: "not stored (no backend configured)" });
  }

  try {
    const db = supabaseAdmin();
    const client = await getClientBySlug(schema.clientSlug);
    if (!client || !client.active) {
      return NextResponse.json({ error: "This form is not currently accepting submissions." }, { status: 403 });
    }

    // Convenience denormalizations for dashboard lists (conventional field ids).
    const submitterName = [answers.first_name, answers.last_name].filter(Boolean).join(" ") || null;
    const submitterEmail = typeof answers.email === "string" ? answers.email : null;

    // ---- store (sensitive fields encrypted) ----
    const stored = encryptSensitive(answers, sensitiveFieldIds(schema));
    const { data: sub, error: insErr } = await db
      .from("submissions")
      .insert({
        client_id: client.id,
        form_id: schema.formId,
        answers: stored,
        submitter_name: submitterName,
        submitter_email: submitterEmail,
      })
      .select("id, created_at")
      .single();
    if (insErr) throw insErr;

    // ---- PDF (from plaintext answers, pre-encryption) ----
    const submittedAt = new Date(sub.created_at);
    const pdfBytes = await generateSubmissionPdf(schema, answers, {
      submittedAt,
      submissionId: sub.id,
    });
    const pdfPath = `${client.slug}/${sub.id}.pdf`;
    const { error: upErr } = await db.storage
      .from(PDF_BUCKET)
      .upload(pdfPath, Buffer.from(pdfBytes), { contentType: "application/pdf" });
    if (upErr) throw upErr;
    await db.from("submissions").update({ pdf_path: pdfPath }).eq("id", sub.id);

    // ---- secure link token (hash stored, raw goes in the email only) ----
    const rawToken = createRawToken();
    await db.from("submission_tokens").insert({
      submission_id: sub.id,
      token_hash: hashToken(rawToken),
      expires_at: tokenExpiry().toISOString(),
    });

    // ---- notify (metadata-only body; PDF attached per client setting) ----
    if (client.notification_emails.length) {
      const origin = req.nextUrl.origin;
      try {
        await sendSubmissionNotification({
          to: client.notification_emails,
          clientName: client.name,
          formTitle: schema.title,
          submitterFirstName: typeof answers.first_name === "string" ? answers.first_name : undefined,
          submittedAt,
          secureLink: `${origin}/s/${rawToken}`,
          linkExpiryDays: TOKEN_TTL_DAYS,
          pdf: client.attach_pdf
            ? { filename: `${schema.formId}-${sub.id.slice(0, 8)}.pdf`, content: Buffer.from(pdfBytes) }
            : undefined,
        });
      } catch (e) {
        // Submission is safely stored — never fail the submitter over email delivery.
        console.error("[submit] notification email failed:", e instanceof Error ? e.message : e);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[submit] pipeline error:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "We couldn't process your submission. Please try again shortly." },
      { status: 500 },
    );
  }
}
