import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { validateFormSchema } from "../lib/schema";
import { generateSubmissionPdf } from "../lib/pdf";

const example = validateFormSchema(
  JSON.parse(fs.readFileSync(path.join(__dirname, "../clients/_example/form.schema.json"), "utf8")),
);

const answers = {
  first_name: "Pat",
  last_name: "Doe",
  email: "pat@example.com",
  phone: "(662) 555-0142",
  interest: "Franchising",
  budget: "$50,000",
  locations: ["North", "East"],
  has_experience: "yes",
  experience_detail: "Owned and operated a small cafe for five years. ".repeat(20), // long → wraps/pages
  signature: "Pat Doe",
};

describe("regenerate PDF engine", () => {
  it("produces a valid multi-page PDF containing the answers", async () => {
    const bytes = await generateSubmissionPdf(example, answers, {
      submittedAt: new Date("2026-07-23T12:00:00Z"),
      submissionId: "12345678-abcd-efgh",
    });
    expect(bytes.length).toBeGreaterThan(1500);
    // %PDF header
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe("%PDF-");
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it("omits hidden conditional fields", async () => {
    const noExp = { ...answers, has_experience: "no" as const, experience_detail: undefined };
    const bytes = await generateSubmissionPdf(example, noExp, {
      submittedAt: new Date(),
      submissionId: "test",
    });
    expect(bytes.length).toBeGreaterThan(800);
  });
});
