/**
 * Submission detail — decrypts sensitive fields server-side for display.
 * Tenant scoping: the query requires BOTH the submission id AND the session
 * user's client_id, so URL tampering across tenants returns 404.
 */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireClientUser } from "@/lib/auth";
import { decryptAnswers } from "@/lib/crypto";
import { loadFormSchema } from "@/lib/tenant";
import { allFields, isVisible } from "@/lib/schema";
import { PDF_BUCKET, supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function SubmissionDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireClientUser();
  if (!user) redirect("/login?next=/dashboard");

  const { id } = await params;
  const db = supabaseAdmin();
  const { data: sub } = await db
    .from("submissions")
    .select("*, clients(slug, name)")
    .eq("id", id)
    .eq("client_id", user.client_id!) // tenant scope — cross-tenant URLs 404
    .maybeSingle();
  if (!sub) notFound();

  const answers = decryptAnswers(sub.answers as Record<string, unknown>);
  const schema = loadFormSchema((sub.clients as { slug: string }).slug);

  let pdfUrl: string | null = null;
  if (sub.pdf_path) {
    const { data: signed } = await db.storage.from(PDF_BUCKET).createSignedUrl(sub.pdf_path, 60);
    pdfUrl = signed?.signedUrl ?? null;
  }

  const fields = schema ? allFields(schema).filter((f) => isVisible(f, answers)) : null;

  return (
    <main>
      <p><Link href="/dashboard">← All submissions</Link></p>
      <h1>{sub.submitter_name ?? "Submission"}</h1>
      <p className="muted">
        {new Date(sub.created_at).toLocaleString("en-US", { dateStyle: "long", timeStyle: "short" })}
        {pdfUrl && <> · <a href={pdfUrl} target="_blank" rel="noreferrer">Download PDF</a></>}
      </p>

      <div className="form-card">
        <table className="data-table detail-table">
          <tbody>
            {fields
              ? fields.map((f) => {
                  const v = answers[f.id];
                  if (v === undefined || v === "") return null;
                  return (
                    <tr key={f.id}>
                      <th>{f.label}{f.sensitive ? " 🔒" : ""}</th>
                      <td>{Array.isArray(v) ? v.join(", ") : f.type === "yesno" ? (v === "yes" ? "Yes" : "No") : String(v)}</td>
                    </tr>
                  );
                })
              : Object.entries(answers).map(([k, v]) => (
                  <tr key={k}><th>{k}</th><td>{Array.isArray(v) ? v.join(", ") : String(v)}</td></tr>
                ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
