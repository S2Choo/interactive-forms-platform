/**
 * Notification email via Resend.
 * SECURITY RULE: the email body contains METADATA ONLY — client name, form
 * title, timestamp, submitter first name. Never field values. The PDF is
 * attached only when the client's attach_pdf setting is true.
 */
import "server-only";
import { Resend } from "resend";

export interface NotifyParams {
  to: string[];
  clientName: string;
  formTitle: string;
  submitterFirstName?: string;
  submittedAt: Date;
  secureLink: string;
  linkExpiryDays: number;
  pdf?: { filename: string; content: Buffer };
}

export async function sendSubmissionNotification(p: NotifyParams) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("Resend env vars missing (see .env.example)");
  const resend = new Resend(apiKey);

  const when = p.submittedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
  const who = p.submitterFirstName ? ` from ${p.submitterFirstName}` : "";

  const html = `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;color:#1c1c1c">
    <h2 style="margin:24px 0 4px">New ${escapeHtml(p.formTitle)} submission</h2>
    <p style="color:#6b7280;margin:0 0 20px">${escapeHtml(p.clientName)} &middot; ${escapeHtml(when)}</p>
    <p>A new submission${escapeHtml(who)} has been received.</p>
    <p style="margin:28px 0">
      <a href="${p.secureLink}"
         style="background:#1f2937;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">
        View submission
      </a>
    </p>
    <p style="color:#6b7280;font-size:13px">
      This secure link expires in ${p.linkExpiryDays} days. ${p.pdf ? "The completed form is attached as a PDF." : "For security, form contents are available via the link only."}
    </p>
  </div>`;

  const { error } = await resend.emails.send({
    from,
    to: p.to,
    subject: `New submission — ${p.formTitle}${who}`,
    html,
    attachments: p.pdf ? [{ filename: p.pdf.filename, content: p.pdf.content }] : undefined,
  });
  if (error) throw new Error(`Resend send failed: ${error.message}`);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
