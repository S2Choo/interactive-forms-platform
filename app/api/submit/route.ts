/**
 * Submission endpoint — Phase 2 stub: validates only, logs nothing sensitive.
 * Phase 4 completes the pipeline: encrypt -> store -> PDF -> secure link -> email.
 * Phase 6 adds: Turnstile verify + rate limiting (honeypot check is live now).
 */
import { NextRequest, NextResponse } from "next/server";
import { buildSubmissionValidator, normalizeAnswers } from "@/lib/schema";
import { loadFormSchema } from "@/lib/tenant";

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

  const schema = body.clientSlug ? loadFormSchema(body.clientSlug) : null;
  if (!schema || schema.formId !== body.formId) {
    return NextResponse.json({ error: "Unknown form" }, { status: 404 });
  }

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

  // TODO Phase 4: encrypt sensitive fields, insert into Supabase, generate PDF,
  // upload to private bucket, create hashed token, send notification email.
  void answers;

  return NextResponse.json({ ok: true });
}
