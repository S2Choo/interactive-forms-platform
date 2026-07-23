/**
 * Secure submission view — reached from the notification email link.
 * Verifies the token hash + expiry server-side, then streams the PDF via a
 * short-lived signed URL. Never indexed (X-Robots-Tag in next.config).
 */
import { hashToken } from "@/lib/tokens";
import { PDF_BUCKET, supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const SIGNED_URL_TTL_SECONDS = 60;

async function resolveToken(rawToken: string) {
  const db = supabaseAdmin();
  const { data: tok } = await db
    .from("submission_tokens")
    .select("submission_id, expires_at")
    .eq("token_hash", hashToken(rawToken))
    .maybeSingle();
  if (!tok) return { status: "invalid" as const };
  if (new Date(tok.expires_at) < new Date()) return { status: "expired" as const };

  const { data: sub } = await db
    .from("submissions")
    .select("id, form_id, pdf_path, submitter_name, created_at, clients(name)")
    .eq("id", tok.submission_id)
    .maybeSingle();
  if (!sub?.pdf_path) return { status: "invalid" as const };

  const { data: signed } = await db.storage
    .from(PDF_BUCKET)
    .createSignedUrl(sub.pdf_path, SIGNED_URL_TTL_SECONDS);
  if (!signed?.signedUrl) return { status: "invalid" as const };

  return { status: "ok" as const, sub, url: signed.signedUrl };
}

export default async function SecureViewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let result: Awaited<ReturnType<typeof resolveToken>>;
  try {
    result = await resolveToken(token);
  } catch {
    result = { status: "invalid" };
  }

  if (result.status !== "ok") {
    return (
      <main className="form-page" style={{ textAlign: "center", paddingTop: 96 }}>
        <h1 style={{ color: "var(--accent)" }}>
          {result.status === "expired" ? "This link has expired" : "Link not found"}
        </h1>
        <p style={{ color: "var(--muted)", maxWidth: 420, margin: "12px auto" }}>
          {result.status === "expired"
            ? "For security, submission links expire after 30 days. Contact your administrator to access this submission from the dashboard."
            : "This link is invalid or has been removed. Check that you used the full link from the notification email."}
        </p>
      </main>
    );
  }

  const clientName = (result.sub as { clients?: { name?: string } }).clients?.name ?? "";
  const when = new Date(result.sub.created_at).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <main className="form-page">
      <header className="form-header">
        <h1>Submission{result.sub.submitter_name ? ` — ${result.sub.submitter_name}` : ""}</h1>
        <p className="form-desc">{clientName} · {when}</p>
        <div className="brand-bar" />
      </header>
      <div className="form-card" style={{ padding: 8 }}>
        <object data={result.url} type="application/pdf" style={{ width: "100%", height: "75vh" }}>
          <p style={{ padding: 24, textAlign: "center" }}>
            Your browser can&apos;t display PDFs inline.{" "}
            <a href={result.url}>Download the submission PDF</a> (link valid for one minute —
            refresh this page for a new one).
          </p>
        </object>
      </div>
    </main>
  );
}
