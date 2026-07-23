"use client";

/**
 * Generic, schema-driven form renderer. Mobile-first, no per-client code.
 * Branding arrives via CSS custom properties set by the page (server component).
 */
import Script from "next/script";
import { useMemo, useState } from "react";
import type { FormField, FormSchema } from "@/lib/schema";
import { isVisible } from "@/lib/schema";

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type Answers = Record<string, string | string[]>;

export default function FormRenderer({ schema }: { schema: FormSchema }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");
  const [serverMsg, setServerMsg] = useState("");

  const fields = useMemo(() => schema.sections.flatMap((s) => s.fields), [schema]);

  function setValue(id: string, value: string | string[]) {
    setAnswers((a) => ({ ...a, [id]: value }));
    setErrors((e) => {
      if (!e[id]) return e;
      const { [id]: _drop, ...rest } = e;
      return rest;
    });
  }

  function clientValidate(): boolean {
    const errs: Record<string, string> = {};
    for (const f of fields) {
      if (!isVisible(f, answers) || !f.required) continue;
      const v = answers[f.id];
      const empty = v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
      if (empty) errs[f.id] = "This field is required";
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`field-${Object.keys(errs)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!clientValidate()) return;
    setStatus("submitting");
    try {
      const fd = new FormData(e.currentTarget);
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientSlug: schema.clientSlug,
          formId: schema.formId,
          answers,
          // honeypot: real users never fill this hidden input
          company_website: String(fd.get("company_website") ?? ""),
          turnstileToken: String(fd.get("cf-turnstile-response") ?? ""),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setServerMsg(body.error ?? "Something went wrong. Please try again.");
        if (body.fieldErrors) setErrors(body.fieldErrors);
        setStatus("error");
        return;
      }
      setStatus("done");
    } catch {
      setServerMsg("Network error — please check your connection and try again.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <div className="form-card success">
        <h2>Thank you!</h2>
        <p>
          Your {schema.title.toLowerCase()} has been submitted to {schema.branding.companyName}.
          The team will review it and follow up with you.
        </p>
      </div>
    );
  }

  return (
    <form className="form-card" onSubmit={onSubmit} noValidate>
      {schema.sections.map((section) => {
        const visibleFields = section.fields.filter((f) => isVisible(f, answers));
        if (!visibleFields.length) return null;
        return (
          <fieldset key={section.title}>
            <legend>{section.title}</legend>
            {section.description && <p className="section-desc">{section.description}</p>}
            {visibleFields.map((f) => (
              <Field key={f.id} field={f} value={answers[f.id]} error={errors[f.id]} onChange={setValue} />
            ))}
          </fieldset>
        );
      })}

      {/* Honeypot — hidden from humans, tempting to bots */}
      <div className="hp-wrap" aria-hidden="true">
        <label htmlFor="company_website">Company website</label>
        <input id="company_website" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      {/* Cloudflare Turnstile human check (rendered only when configured) */}
      {TURNSTILE_SITE_KEY && (
        <>
          <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer />
          <div className="cf-turnstile" data-sitekey={TURNSTILE_SITE_KEY} data-theme="light" />
        </>
      )}

      {status === "error" && <p className="form-error" role="alert">{serverMsg}</p>}

      <button type="submit" className="submit-btn" disabled={status === "submitting"}>
        {status === "submitting" ? "Submitting…" : "Submit"}
      </button>
      <p className="privacy-note">
        Your information is transmitted securely (encrypted in transit and at rest) and shared only
        with {schema.branding.companyName}.
      </p>
    </form>
  );
}

function Field({
  field: f,
  value,
  error,
  onChange,
}: {
  field: FormField;
  value: string | string[] | undefined;
  error?: string;
  onChange: (id: string, v: string | string[]) => void;
}) {
  const common = {
    id: `input-${f.id}`,
    "aria-invalid": !!error || undefined,
    "aria-describedby": error ? `err-${f.id}` : undefined,
  };
  const str = typeof value === "string" ? value : "";

  let control: React.ReactNode;
  switch (f.type) {
    case "textarea":
      control = (
        <textarea {...common} rows={4} placeholder={f.placeholder} value={str}
          maxLength={f.validation?.maxLength ?? 5000}
          onChange={(e) => onChange(f.id, e.target.value)} />
      );
      break;
    case "select":
      control = (
        <select {...common} value={str} onChange={(e) => onChange(f.id, e.target.value)}>
          <option value="">Select…</option>
          {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
      break;
    case "radio":
    case "yesno": {
      const opts = f.type === "yesno" ? ["yes", "no"] : (f.options ?? []);
      control = (
        <div className="choice-group" role="radiogroup" aria-labelledby={`label-${f.id}`}>
          {opts.map((o) => (
            <label key={o} className={`choice ${str === o ? "checked" : ""}`}>
              <input type="radio" name={f.id} value={o} checked={str === o}
                onChange={(e) => onChange(f.id, e.target.value)} />
              <span>{f.type === "yesno" ? (o === "yes" ? "Yes" : "No") : o}</span>
            </label>
          ))}
        </div>
      );
      break;
    }
    case "checkbox": {
      const arr = Array.isArray(value) ? value : [];
      control = (
        <div className="choice-group">
          {f.options?.map((o) => (
            <label key={o} className={`choice ${arr.includes(o) ? "checked" : ""}`}>
              <input type="checkbox" value={o} checked={arr.includes(o)}
                onChange={(e) =>
                  onChange(f.id, e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))
                } />
              <span>{o}</span>
            </label>
          ))}
        </div>
      );
      break;
    }
    default: {
      const inputMode =
        f.type === "phone" ? "tel" :
        f.type === "currency" || f.type === "number" ? "decimal" :
        f.type === "email" ? "email" : undefined;
      const htmlType =
        f.type === "email" ? "email" :
        f.type === "phone" ? "tel" :
        f.type === "date" ? "date" :
        f.type === "number" ? "number" : "text";
      control = (
        <input {...common} type={htmlType} inputMode={inputMode as never} placeholder={f.placeholder}
          value={str} maxLength={f.validation?.maxLength ?? 500}
          autoComplete={f.type === "email" ? "email" : f.type === "phone" ? "tel" : undefined}
          onChange={(e) => onChange(f.id, e.target.value)} />
      );
    }
  }

  return (
    <div className="field" id={`field-${f.id}`}>
      <label id={`label-${f.id}`} htmlFor={`input-${f.id}`}>
        {f.label} {f.required && <span className="req" aria-hidden="true">*</span>}
        {f.sensitive && <span className="lock" title="Encrypted at rest"> 🔒</span>}
      </label>
      {f.help && <p className="help">{f.help}</p>}
      {control}
      {error && <p className="field-error" id={`err-${f.id}`} role="alert">{error}</p>}
    </div>
  );
}
