import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import {
  buildSubmissionValidator,
  isVisible,
  normalizeAnswers,
  sensitiveFieldIds,
  validateFormSchema,
} from "../lib/schema";

const example = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../clients/_example/form.schema.json"), "utf8"),
);

describe("meta-validation", () => {
  it("accepts the example schema", () => {
    expect(() => validateFormSchema(example)).not.toThrow();
  });

  it("rejects duplicate field ids", () => {
    const bad = structuredClone(example);
    bad.sections[0].fields[1].id = bad.sections[0].fields[0].id;
    expect(() => validateFormSchema(bad)).toThrow(/duplicate/);
  });

  it("rejects select without options", () => {
    const bad = structuredClone(example);
    bad.sections[1].fields[0].options = [];
    expect(() => validateFormSchema(bad)).toThrow();
  });

  it("rejects showIf referencing unknown field", () => {
    const bad = structuredClone(example);
    bad.sections[1].fields[1].showIf = { fieldId: "nope", equals: "x" };
    expect(() => validateFormSchema(bad)).toThrow(/unknown field/);
  });
});

describe("submission validation", () => {
  const schema = validateFormSchema(example);
  const good = {
    first_name: "Pat",
    last_name: "Doe",
    email: "pat@example.com",
    phone: "(662) 555-0142",
    interest: "Franchising",
    has_experience: "yes",
    experience_detail: "Ran a cafe for 5 years",
    signature: "Pat Doe",
  };

  it("accepts a valid payload", () => {
    expect(buildSubmissionValidator(schema, good).safeParse(good).success).toBe(true);
  });

  it("rejects missing required field", () => {
    const { email: _e, ...missing } = good;
    const res = buildSubmissionValidator(schema, missing).safeParse(missing);
    expect(res.success).toBe(false);
  });

  it("rejects bad email", () => {
    const bad = { ...good, email: "not-an-email" };
    expect(buildSubmissionValidator(schema, bad).safeParse(bad).success).toBe(false);
  });

  it("rejects option not in list", () => {
    const bad = { ...good, interest: "Hacking" };
    expect(buildSubmissionValidator(schema, bad).safeParse(bad).success).toBe(false);
  });

  it("requires conditional field only when visible", () => {
    // interest=Other makes interest_other required
    const withOther = { ...good, interest: "Other" };
    expect(buildSubmissionValidator(schema, withOther).safeParse(withOther).success).toBe(false);
    const withOtherFilled = { ...withOther, interest_other: "Ghost kitchens" };
    expect(buildSubmissionValidator(schema, withOtherFilled).safeParse(withOtherFilled).success).toBe(true);
  });

  it("strips hidden-field answers on normalize", () => {
    const sneaky = { ...good, has_experience: "no", experience_detail: "should be dropped" };
    const norm = normalizeAnswers(schema, sneaky);
    expect(norm.experience_detail).toBeUndefined();
  });
});

describe("helpers", () => {
  const schema = validateFormSchema(example);

  it("showIf boolean maps to yesno", () => {
    const f = schema.sections[1].fields.find((x) => x.id === "experience_detail")!;
    expect(isVisible(f, { has_experience: "yes" })).toBe(true);
    expect(isVisible(f, { has_experience: "no" })).toBe(false);
  });

  it("collects sensitive field ids", () => {
    const ids = sensitiveFieldIds(schema);
    expect(ids.has("dob")).toBe(true);
    expect(ids.has("budget")).toBe(true);
    expect(ids.has("email")).toBe(false);
  });
});
