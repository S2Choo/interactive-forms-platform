/**
 * Client dashboard — submissions list. TENANT SCOPING: every query filters by
 * the signed-in user's client_id from app_users; the URL carries no tenant id
 * that could be tampered with.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireClientUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; from?: string; to?: string; page?: string }>;
}) {
  const user = await requireClientUser();
  if (!user) redirect("/login?next=/dashboard");

  const { q, from, to, page } = await searchParams;
  const pageNum = Math.max(1, Number(page ?? 1) || 1);

  const db = supabaseAdmin();
  let query = db
    .from("submissions")
    .select("id, form_id, submitter_name, submitter_email, created_at", { count: "exact" })
    .eq("client_id", user.client_id!) // tenant scope — from session, never URL
    .order("created_at", { ascending: false })
    .range((pageNum - 1) * PAGE_SIZE, pageNum * PAGE_SIZE - 1);

  if (q) query = query.or(`submitter_name.ilike.%${q}%,submitter_email.ilike.%${q}%`);
  if (from) query = query.gte("created_at", from);
  if (to) query = query.lte("created_at", `${to}T23:59:59`);

  const { data: rows, count } = await query;
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));

  const exportQs = new URLSearchParams();
  if (q) exportQs.set("q", q);
  if (from) exportQs.set("from", from);
  if (to) exportQs.set("to", to);

  return (
    <main>
      <div className="dash-toolbar">
        <form className="dash-filters" method="get">
          <input name="q" placeholder="Search name or email…" defaultValue={q ?? ""} />
          <label>From <input type="date" name="from" defaultValue={from ?? ""} /></label>
          <label>To <input type="date" name="to" defaultValue={to ?? ""} /></label>
          <button className="submit-btn secondary">Filter</button>
        </form>
        <a className="submit-btn secondary" href={`/api/dashboard/export?${exportQs}`}>
          Export CSV
        </a>
      </div>

      <table className="data-table">
        <thead>
          <tr><th>Submitted</th><th>Name</th><th>Email</th><th>Form</th><th></th></tr>
        </thead>
        <tbody>
          {(rows ?? []).map((s) => (
            <tr key={s.id}>
              <td>{new Date(s.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</td>
              <td>{s.submitter_name ?? "—"}</td>
              <td>{s.submitter_email ?? "—"}</td>
              <td>{s.form_id}</td>
              <td><Link href={`/dashboard/submissions/${s.id}`}>View</Link></td>
            </tr>
          ))}
          {!rows?.length && <tr><td colSpan={5}><em>No submissions yet.</em></td></tr>}
        </tbody>
      </table>

      {totalPages > 1 && (
        <p className="muted">
          Page {pageNum} of {totalPages}{" "}
          {pageNum > 1 && <Link href={`/dashboard?page=${pageNum - 1}`}>← Prev</Link>}{" "}
          {pageNum < totalPages && <Link href={`/dashboard?page=${pageNum + 1}`}>Next →</Link>}
        </p>
      )}
    </main>
  );
}
