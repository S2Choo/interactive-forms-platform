import { redirect } from "next/navigation";
import { requireOperator } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const operator = await requireOperator();
  if (!operator) redirect("/login?next=/admin");

  return (
    <div className="panel-shell">
      <nav className="panel-nav">
        <span className="panel-brand">Interactive Forms — Admin</span>
        <span className="panel-user">{operator.email}</span>
      </nav>
      <div className="panel-body">{children}</div>
    </div>
  );
}
