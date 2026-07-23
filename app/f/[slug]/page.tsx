import { notFound } from "next/navigation";
import FormRenderer from "@/components/FormRenderer";
import { loadFormSchema } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const schema = loadFormSchema(slug);
  if (!schema) return { title: "Form not found" };
  return {
    title: `${schema.title} — ${schema.branding.companyName}`,
    description: schema.description ?? `${schema.branding.companyName} ${schema.title}`,
  };
}

export default async function FormPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const schema = loadFormSchema(slug);
  if (!schema) notFound();

  const brandVars = {
    "--brand": schema.branding.primaryColor,
    ...(schema.branding.accentColor ? { "--accent": schema.branding.accentColor } : {}),
  } as React.CSSProperties;

  return (
    <main className="form-page" style={brandVars}>
      <header className="form-header">
        {schema.branding.logoPath && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="logo" src={`/api/brand/${slug}/${schema.branding.logoPath}`} alt={`${schema.branding.companyName} logo`} />
        )}
        <h1>{schema.title}</h1>
        {schema.description && <p className="form-desc">{schema.description}</p>}
        <div className="brand-bar" />
      </header>
      <FormRenderer schema={schema} />
    </main>
  );
}
