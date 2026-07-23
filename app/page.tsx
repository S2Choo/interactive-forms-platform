/** Platform root — intentionally blank-ish; forms live at /f/<client> or custom domains. */
export default function Home() {
  return (
    <main className="form-page" style={{ textAlign: "center", paddingTop: 96 }}>
      <h1 style={{ color: "var(--accent)" }}>Interactive Forms</h1>
      <p style={{ color: "var(--muted)" }}>Secure digital forms for business.</p>
    </main>
  );
}
