/** Validates every clients/<slug>/form.schema.json against the meta-schema. */
import fs from "fs";
import path from "path";
import { formSchemaZ } from "../lib/schema";

const clientsDir = path.join(process.cwd(), "clients");
let failed = false;

for (const dir of fs.readdirSync(clientsDir, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const file = path.join(clientsDir, dir.name, "form.schema.json");
  if (!fs.existsSync(file)) {
    console.warn(`(skip) ${dir.name}: no form.schema.json`);
    continue;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const parsed = formSchemaZ.parse(raw);
    if (parsed.clientSlug !== dir.name) {
      throw new Error(`clientSlug "${parsed.clientSlug}" does not match folder "${dir.name}"`);
    }
    const count = parsed.sections.reduce((n, s) => n + s.fields.length, 0);
    console.log(`OK   ${dir.name}: ${count} fields, pdfMode=${parsed.pdfMode}`);
  } catch (e) {
    failed = true;
    console.error(`FAIL ${dir.name}:`);
    console.error(e instanceof Error ? e.message : e);
  }
}

process.exit(failed ? 1 : 0);
