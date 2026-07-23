import Link from "next/link";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const db = supabaseAdmin();
  const { data: clients } = await db.from("clients").select("*").order("name");
  const { data: counts } = await db.from("submissions").select("client_id");
  const countBy = new Map<string, number>();
  for (const row of counts ?? []) {
    countBy.set(row.client_id, (countBy.get(row.client_id) ?? 0) + 1);
  }

  return (
    <main>
      <h1>Clients</h1>
      <table className="data-table">
        <thead>
          <tr><th>Client</th><th>Status</th><th>Delivery</th><th>Recipients</th><th>Submissions</th></tr>
        </thead>
        <tbody>
          {(clients ?? []).map((c) => (
            <tr key={c.id}>
              <td><Link href={`/admin/clients/${c.slug}`}>{c.name}</Link></td>
              <td>{c.active ? "Active" : "Paused"}</td>
              <td>{c.attach_pdf ? "Email + PDF" : "Secure link only"}</td>
              <td>{c.notification_emails.length ? c.notification_emails.join(", ") : <em>none set</em>}</td>
              <td>{countBy.get(c.id) ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
