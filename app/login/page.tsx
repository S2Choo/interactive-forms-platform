"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createBrowserClient } from "@supabase/ssr";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const supa = createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      );
      const { error } = await supa.auth.signInWithPassword({ email, password });
      if (error) {
        setError("Invalid email or password.");
        setBusy(false);
        return;
      }
      // Role-based landing: ask the server who we are.
      const me = await fetch("/api/me").then((r) => r.json()).catch(() => null);
      const next = params.get("next");
      window.location.href =
        next && next.startsWith("/") ? next : me?.role === "operator" ? "/admin" : "/dashboard";
    } catch {
      setError("Sign-in failed. Please try again.");
      setBusy(false);
    }
  }

  return (
    <main className="form-page" style={{ maxWidth: 420 }}>
      <header className="form-header">
        <h1>Sign in</h1>
        <p className="form-desc">Interactive Forms</p>
        <div className="brand-bar" />
      </header>
      {params.get("unconfigured") ? (
        <div className="form-card"><p>The backend isn&apos;t configured yet — sign-in is unavailable.</p></div>
      ) : (
        <form className="form-card" onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={email}
              onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" required value={password}
              onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="submit-btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          <p className="privacy-note">Accounts are provisioned by your administrator.</p>
        </form>
      )}
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
