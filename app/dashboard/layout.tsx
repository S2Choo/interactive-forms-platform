import { redirect } from "next/navigation";
import { requireClientUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireClientUser();
  if (!user) redirect("/login?next=/dashboard");

  const { data: client } = await supabaseAdmin()
    .from("clients")
    .select("name")
    .eq("id", user.client_id!)
    .maybeSingle();

  return (
    <div className="panel-shell">
      <nav className="panel-nav">
        <span className="panel-brand">{client?.name ?? "Dashboard"} — Submissions</span>
        <span className="panel-user">{user.email}</span>
      </nav>
      <div className="panel-body">{children}</div>
    </div>
  );
}
