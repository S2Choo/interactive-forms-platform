/**
 * PDF generation — three engines selected by the schema's pdfMode:
 *   acroform   — fill the original PDF's AcroForm fields, then flatten (best fidelity)
 *   overlay    — draw text at mapped coordinates over the original flat PDF
 *   regenerate — compose a clean branded PDF from the schema (no source layout)
 *
 * All pure-JS (pdf-lib) — runs in Vercel serverless without headless Chrome.
 * Long answers that don't fit acroform/overlay layouts go to a "Continued
 * responses" appendix page rendered regenerate-style.
 */
import "server-only";
import fs from "fs";
import path from "path";
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from "pdf-lib";
import type { FormField, FormSchema } from "./schema";
import { allFields, isVisible } from "./schema";

const OVERFLOW_LIMIT = 90; // chars that fit a typical field slot before overflowing

function sourcePdfPath(slug: string): string {
  return path.join(process.cwd(), "clients", slug, "source.pdf");
}

function displayValue(f: FormField, v: unknown): string {
  if (v === undefined || v === null || v === "") return "";
  if (Array.isArray(v)) return v.join(", ");
  if (f.type === "yesno") return v === "yes" ? "Yes" : "No";
  return String(v);
}

export async function generateSubmissionPdf(
  schema: FormSchema,
  answers: Record<string, unknown>, // DECRYPTED values
  meta: { submittedAt: Date; submissionId: string },
): Promise<Uint8Array> {
  switch (schema.pdfMode) {
    case "acroform":
      return fillAcroform(schema, answers, meta);
    case "overlay":
      return overlayPdf(schema, answers, meta);
    case "regenerate":
    default:
      return regeneratePdf(schema, answers, meta);
  }
}

// ---------- acroform ----------

async function fillAcroform(
  schema: FormSchema,
  answers: Record<string, unknown>,
  meta: { submittedAt: Date; submissionId: string },
): Promise<Uint8Array> {
  const bytes = fs.readFileSync(sourcePdfPath(schema.clientSlug));
  const doc = await PDFDocument.load(bytes);
  const form = doc.getForm();
  const overflow: Array<[FormField, string]> = [];

  for (const f of allFields(schema)) {
    if (!isVisible(f, answers)) continue;
    const value = displayValue(f, answers[f.id]);
    if (!value) continue;
    const target = f.pdf?.acroField;
    if (!target) {
      overflow.push([f, value]);
      continue;
    }
    try {
      if (f.type === "checkbox" || f.type === "yesno" || f.type === "radio" || f.type === "select") {
        // Try checkbox/radio group first, fall back to text
        try {
          const cb = form.getCheckBox(target);
          if (answers[f.id] === "yes" || answers[f.id] === true) cb.check();
          continue;
        } catch { /* not a checkbox */ }
        try {
          form.getRadioGroup(target).select(String(answers[f.id]));
          continue;
        } catch { /* not a radio group */ }
      }
      const tf = form.getTextField(target);
      if (value.length > OVERFLOW_LIMIT) {
        tf.setText(value.slice(0, OVERFLOW_LIMIT - 12) + "… (see p. end)");
        overflow.push([f, value]);
      } else {
        tf.setText(value);
      }
    } catch {
      overflow.push([f, value]); // field name mismatch — never lose data
    }
  }

  form.flatten();
  if (overflow.length) await appendContinuation(doc, schema, overflow, meta);
  await stampFooter(doc, meta);
  return doc.save();
}

// ---------- overlay ----------

async function overlayPdf(
  schema: FormSchema,
  answers: Record<string, unknown>,
  meta: { submittedAt: Date; submissionId: string },
): Promise<Uint8Array> {
  const bytes = fs.readFileSync(sourcePdfPath(schema.clientSlug));
  const doc = await PDFDocument.load(bytes);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  const overflow: Array<[FormField, string]> = [];

  for (const f of allFields(schema)) {
    if (!isVisible(f, answers)) continue;
    const value = displayValue(f, answers[f.id]);
    if (!value) continue;
    const ov = f.pdf?.overlay;
    if (!ov || ov.page >= pages.length || value.length > OVERFLOW_LIMIT) {
      overflow.push([f, value]);
      if (ov && ov.page < pages.length && value.length > OVERFLOW_LIMIT) {
        pages[ov.page].drawText("(see continued responses)", {
          x: ov.x, y: ov.y, size: ov.size ?? 9, font, color: rgb(0.2, 0.2, 0.2),
        });
      }
      continue;
    }
    pages[ov.page].drawText(value, {
      x: ov.x, y: ov.y, size: ov.size ?? 10, font, color: rgb(0.1, 0.1, 0.1),
    });
  }

  if (overflow.length) await appendContinuation(doc, schema, overflow, meta);
  await stampFooter(doc, meta);
  return doc.save();
}

// ---------- regenerate ----------

const M = 54; // page margin
const LINE = 14;

async function regeneratePdf(
  schema: FormSchema,
  answers: Record<string, unknown>,
  meta: { submittedAt: Date; submissionId: string },
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const brand = hexToRgb(schema.branding.primaryColor);

  let page = doc.addPage();
  let { height } = page.getSize();
  let y = height - M;

  const newPageIfNeeded = (needed: number) => {
    if (y - needed < M) {
      page = doc.addPage();
      height = page.getSize().height;
      y = height - M;
    }
  };

  // Header
  page.drawText(schema.branding.companyName, { x: M, y, size: 18, font: bold, color: brand });
  y -= 24;
  page.drawText(schema.title, { x: M, y, size: 13, font: bold, color: rgb(0.15, 0.15, 0.15) });
  y -= 16;
  page.drawText(
    `Submitted ${meta.submittedAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}`,
    { x: M, y, size: 9, font, color: rgb(0.4, 0.4, 0.4) },
  );
  y -= 10;
  page.drawLine({ start: { x: M, y }, end: { x: page.getSize().width - M, y }, thickness: 2, color: brand });
  y -= 20;

  for (const section of schema.sections) {
    const visibleFields = section.fields.filter((f) => isVisible(f, answers));
    if (!visibleFields.length) continue;
    newPageIfNeeded(40);
    page.drawText(section.title, { x: M, y, size: 12, font: bold, color: brand });
    y -= 20;

    for (const f of visibleFields) {
      const value = displayValue(f, answers[f.id]) || "—";
      const lines = wrapText(value, font, 10, page.getSize().width - 2 * M - 12);
      newPageIfNeeded(LINE + lines.length * LINE + 8);
      page.drawText(f.label, { x: M, y, size: 9, font: bold, color: rgb(0.35, 0.35, 0.35) });
      y -= LINE;
      for (const line of lines) {
        newPageIfNeeded(LINE);
        page.drawText(line, { x: M + 12, y, size: 10, font, color: rgb(0.1, 0.1, 0.1) });
        y -= LINE;
      }
      y -= 6;
    }
    y -= 8;
  }

  await stampFooter(doc, meta);
  return doc.save();
}

// ---------- shared helpers ----------

async function appendContinuation(
  doc: PDFDocument,
  schema: FormSchema,
  entries: Array<[FormField, string]>,
  _meta: { submittedAt: Date },
) {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const brand = hexToRgb(schema.branding.primaryColor);
  let page = doc.addPage();
  let y = page.getSize().height - M;
  page.drawText("Continued responses", { x: M, y, size: 14, font: bold, color: brand });
  y -= 26;
  for (const [f, value] of entries) {
    const lines = wrapText(value, font, 10, page.getSize().width - 2 * M - 12);
    if (y - (LINE + lines.length * LINE + 8) < M) {
      page = doc.addPage();
      y = page.getSize().height - M;
    }
    page.drawText(f.label, { x: M, y, size: 9, font: bold, color: rgb(0.35, 0.35, 0.35) });
    y -= LINE;
    for (const line of lines) {
      if (y - LINE < M) { page = doc.addPage(); y = page.getSize().height - M; }
      page.drawText(line, { x: M + 12, y, size: 10, font, color: rgb(0.1, 0.1, 0.1) });
      y -= LINE;
    }
    y -= 10;
  }
}

async function stampFooter(doc: PDFDocument, meta: { submissionId: string }) {
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  pages.forEach((p: PDFPage, i: number) => {
    p.drawText(`Submission ${meta.submissionId.slice(0, 8)} — page ${i + 1} of ${pages.length}`, {
      x: M, y: 28, size: 7.5, font, color: rgb(0.55, 0.55, 0.55),
    });
  });
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    let current = "";
    for (const word of rawLine.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    lines.push(current);
  }
  return lines.length ? lines : [""];
}

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
