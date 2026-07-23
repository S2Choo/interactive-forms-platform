import { notFound } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase";
import ClientSettingsForm from "./settings-form";

export const dynamic = "force-dynamic";

export default async function ClientAdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const db = supabaseAdmin();
  const { data: client } = await db.from("clients").select("*").eq("slug", slug).maybeSingle();
  if (!client) notFound();

  const { data: users } = await db
    .from("app_users")
    .select("id, email, active, created_at")
    .eq("client_id", client.id)
    .order("email");

  const { count } = await db
    .from("submissions")
    .select("id", { count: "exact", head: true })
    .eq("client_id", client.id);

  return (
    <main>
      <p><a href="/admin">← All clients</a></p>
      <h1>{client.name}</h1>
      <p className="muted">
        Form URL: <code>/f/{client.slug}</code> · {count ?? 0} submissions
      </p>
      <ClientSettingsForm client={client} users={users ?? []} />
    </main>
  );
}
