/**
 * Generates a sample PDF for a client's form using auto-filled dummy data —
 * lets you preview the notification PDF before the form is live.
 * Usage: npx tsx scripts/sample-pdf.ts <client-slug> [output.pdf]
 * NEVER use real PII here — values are synthetic by construction.
 */
import fs from "fs";
import path from "path";
import { validateFormSchema, allFields, isVisible, type FormField } from "../lib/schema";
import { generateSubmissionPdf } from "../lib/pdf";

function dummyValue(f: FormField): unknown {
  switch (f.type) {
    case "email": return "sample@example.com";
    case "phone": return "(555) 555-0142";
    case "currency": return "$12,345";
    case "number": return f.validation?.min ?? 2;
    case "date": return "2026-01-15";
    case "select":
    case "radio": return f.options?.[0];
    case "checkbox": return f.options?.slice(0, 1) ?? [];
    case "yesno": return "yes";
    case "signature": return "Sample Q. Applicant";
    case "textarea": return "Sample multi-line response to demonstrate wrapping in the generated PDF. ".repeat(4);
    default: {
      if (f.validation?.pattern) {
        // Common patterns get plausible synthetic values
        if (f.validation.pattern.includes("d{3}-?\\d{2}")) return "000-00-0000";
        if (f.validation.pattern.includes("d{5}")) return "38801";
        if (f.validation.pattern.includes("[A-Za-z]{2}")) return "MS";
      }
      return `Sample ${f.label.toLowerCase().slice(0, 30)}`;
    }
  }
}

async function main() {
  const slug = process.argv[2];
  if (!slug) {
    console.error("Usage: npx tsx scripts/sample-pdf.ts <client-slug> [output.pdf]");
    process.exit(1);
  }
  const schemaPath = path.join(process.cwd(), "clients", slug, "form.schema.json");
  const schema = validateFormSchema(JSON.parse(fs.readFileSync(schemaPath, "utf8")));

  // Two passes so showIf fields resolve against the dummy answers.
  const answers: Record<string, unknown> = {};
  for (const f of allFields(schema)) answers[f.id] = dummyValue(f);
  for (const f of allFields(schema)) if (!isVisible(f, answers)) delete answers[f.id];

  const bytes = await generateSubmissionPdf(schema, answers, {
    submittedAt: new Date(),
    submissionId: `sample-${slug}`,
  });
  const out = process.argv[3] ?? path.join(process.cwd(), ".sample", `${slug}-sample.pdf`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(bytes));

  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(bytes);
  console.log(`OK: ${doc.getPageCount()} pages, ${bytes.length} bytes -> ${out}`);
}

main();
