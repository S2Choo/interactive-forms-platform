/**
 * Form schema engine — the heart of the config-driven design.
 *
 * A client form is defined entirely by clients/<slug>/form.schema.json.
 * This module provides:
 *   - TypeScript types for the schema format
 *   - a Zod meta-validator (is the schema file itself well-formed?)
 *   - a Zod generator (schema -> runtime validator for submission payloads)
 *
 * One source of truth: the same generated Zod validator runs client-side
 * (inline errors) and server-side (authoritative, in /api/submit).
 */
import { z } from "zod";

// ---------- Schema format types ----------

export type FieldType =
  | "text"
  | "email"
  | "phone"
  | "currency"
  | "number"
  | "date"
  | "select"
  | "radio"
  | "checkbox" // multi-select list of options
  | "yesno"
  | "textarea"
  | "signature"; // typed full legal name

export interface ShowIf {
  fieldId: string;
  equals: string | boolean;
}

export interface FieldPdfMap {
  acroField?: string; // AcroForm field name in the source PDF
  overlay?: { page: number; x: number; y: number; size?: number };
}

export interface FormField {
  id: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Encrypt this field's value at rest (SSN, financials, DOB...). */
  sensitive?: boolean;
  placeholder?: string;
  help?: string;
  options?: string[]; // select | radio | checkbox
  validation?: {
    pattern?: string;
    patternMessage?: string;
    minLength?: number;
    maxLength?: number;
    min?: number;
    max?: number;
  };
  showIf?: ShowIf;
  pdf?: FieldPdfMap;
}

export interface FormSection {
  title: string;
  description?: string;
  fields: FormField[];
}

export interface Branding {
  logoPath?: string; // under clients/<slug>/brand/, served via /api/brand/<slug>/<file>
  primaryColor: string;
  accentColor?: string;
  companyName: string;
}

export interface FormSchema {
  formId: string;
  clientSlug: string;
  title: string;
  description?: string;
  branding: Branding;
  /** How the notification PDF is produced. */
  pdfMode: "acroform" | "overlay" | "regenerate";
  sections: FormSection[];
}

// ---------- Meta-validation (is the schema file well-formed?) ----------

const showIfZ = z.object({ fieldId: z.string(), equals: z.union([z.string(), z.boolean()]) });

const fieldZ = z
  .object({
    id: z.string().regex(/^[a-z0-9_]+$/, "field id must be snake_case"),
    label: z.string().min(1),
    type: z.enum([
      "text", "email", "phone", "currency", "number", "date",
      "select", "radio", "checkbox", "yesno", "textarea", "signature",
    ]),
    required: z.boolean().optional(),
    sensitive: z.boolean().optional(),
    placeholder: z.string().optional(),
    help: z.string().optional(),
    options: z.array(z.string().min(1)).optional(),
    validation: z
      .object({
        pattern: z.string().optional(),
        patternMessage: z.string().optional(),
        minLength: z.number().int().optional(),
        maxLength: z.number().int().optional(),
        min: z.number().optional(),
        max: z.number().optional(),
      })
      .optional(),
    showIf: showIfZ.optional(),
    pdf: z
      .object({
        acroField: z.string().optional(),
        overlay: z
          .object({ page: z.number().int(), x: z.number(), y: z.number(), size: z.number().optional() })
          .optional(),
      })
      .optional(),
  })
  .refine((f) => !["select", "radio", "checkbox"].includes(f.type) || (f.options?.length ?? 0) > 0, {
    message: "select/radio/checkbox fields require options",
  });

export const formSchemaZ = z
  .object({
    formId: z.string().regex(/^[a-z0-9-]+$/),
    clientSlug: z.string().regex(/^[a-z0-9_-]+$/),
    title: z.string().min(1),
    description: z.string().optional(),
    branding: z.object({
      logoPath: z.string().optional(),
      primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      companyName: z.string().min(1),
    }),
    pdfMode: z.enum(["acroform", "overlay", "regenerate"]),
    sections: z.array(
      z.object({
        title: z.string(),
        description: z.string().optional(),
        fields: z.array(fieldZ).min(1),
      }),
    ).min(1),
  })
  .superRefine((s, ctx) => {
    const ids = s.sections.flatMap((sec) => sec.fields.map((f) => f.id));
    const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dupes.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `duplicate field ids: ${dupes.join(", ")}` });
    }
    for (const sec of s.sections) {
      for (const f of sec.fields) {
        if (f.showIf && !ids.includes(f.showIf.fieldId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `field "${f.id}" showIf references unknown field "${f.showIf.fieldId}"`,
          });
        }
      }
    }
  });

export function validateFormSchema(raw: unknown): FormSchema {
  return formSchemaZ.parse(raw) as FormSchema;
}

// ---------- Submission-payload validator generation ----------

const PHONE_RE = /^[+()\-.\s\d]{7,20}$/;
const CURRENCY_RE = /^\$?[\d,]+(\.\d{1,2})?$/;

function baseValidator(f: FormField): z.ZodTypeAny {
  const v = f.validation ?? {};
  switch (f.type) {
    case "email":
      return z.string().trim().email("Enter a valid email address").max(v.maxLength ?? 254);
    case "phone":
      return z.string().trim().regex(PHONE_RE, "Enter a valid phone number");
    case "currency":
      return z.string().trim().regex(CURRENCY_RE, "Enter a dollar amount, e.g. 25,000");
    case "number": {
      let n = z.coerce.number({ invalid_type_error: "Enter a number" });
      if (v.min !== undefined) n = n.min(v.min, `Must be at least ${v.min}`);
      if (v.max !== undefined) n = n.max(v.max, `Must be at most ${v.max}`);
      return n;
    }
    case "date":
      return z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");
    case "select":
    case "radio":
      return z.string().refine((val) => (f.options ?? []).includes(val), "Choose one of the listed options");
    case "checkbox":
      return z.array(z.string().refine((val) => (f.options ?? []).includes(val))).default([]);
    case "yesno":
      return z.enum(["yes", "no"]);
    case "signature":
      return z.string().trim().min(2, "Type your full legal name").max(120);
    case "textarea":
      return z.string().trim().max(v.maxLength ?? 5000);
    case "text":
    default: {
      let s = z.string().trim().max(v.maxLength ?? 500);
      if (v.minLength) s = s.min(v.minLength);
      if (v.pattern) s = s.regex(new RegExp(v.pattern), v.patternMessage ?? "Invalid format");
      return s;
    }
  }
}

/** True when the field is visible given current answers (showIf logic). */
export function isVisible(f: FormField, answers: Record<string, unknown>): boolean {
  if (!f.showIf) return true;
  const actual = answers[f.showIf.fieldId];
  const expected = f.showIf.equals;
  if (typeof expected === "boolean") return (actual === "yes") === expected;
  return actual === expected;
}

export function allFields(schema: FormSchema): FormField[] {
  return schema.sections.flatMap((s) => s.fields);
}

/**
 * Build the authoritative Zod validator for a submission payload.
 * Conditional (showIf-hidden) and non-required fields become optional;
 * hidden-field values are stripped server-side before storage.
 */
export function buildSubmissionValidator(schema: FormSchema, answers: Record<string, unknown>) {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const f of allFields(schema)) {
    const visible = isVisible(f, answers);
    let v = baseValidator(f);
    if (f.required && visible) {
      if (f.type === "checkbox") v = z.array(z.string()).min(1, "Select at least one");
      else if (v instanceof z.ZodString) v = v.min(1, "This field is required");
    } else {
      v = v.optional().or(z.literal("")).or(z.undefined());
    }
    shape[f.id] = visible ? v : z.any().optional();
  }
  return z.object(shape).strict();
}

/** Strip hidden-field answers and unknown keys; returns only storable values. */
export function normalizeAnswers(schema: FormSchema, raw: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const f of allFields(schema)) {
    if (!isVisible(f, raw)) continue;
    if (raw[f.id] !== undefined && raw[f.id] !== "") out[f.id] = raw[f.id];
  }
  return out;
}

export function sensitiveFieldIds(schema: FormSchema): Set<string> {
  return new Set(allFields(schema).filter((f) => f.sensitive).map((f) => f.id));
}
