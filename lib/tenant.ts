/**
 * Tenant resolution — maps an incoming request to a client's form config.
 *
 * Two access paths:
 *   1. Path-based (POC + fallback):   ourapp.vercel.app/f/<clientSlug>
 *   2. Custom domain (post-sale):     forms.lostpizzaco.com  -> middleware
 *      rewrites to /f/<clientSlug> using the DOMAIN_MAP below.
 *
 * Server-only module (reads the filesystem).
 */
import fs from "fs";
import path from "path";
import { FormSchema, validateFormSchema } from "./schema";

/** Custom domain -> client slug. Extend as clients add CNAMEs (requires deploy). */
export const DOMAIN_MAP: Record<string, string> = {
  "forms.lostpizzaco.com": "lost-pizza-co",
};

const CLIENTS_DIR = path.join(process.cwd(), "clients");

export function clientSlugs(): string[] {
  return fs
    .readdirSync(CLIENTS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
}

/** Load + validate a client's form schema. Returns null if the client doesn't exist. */
export function loadFormSchema(slug: string): FormSchema | null {
  // Defense in depth: slug comes from the URL — never let it traverse paths.
  if (!/^[a-z0-9-_]+$/.test(slug)) return null;
  const file = path.join(CLIENTS_DIR, slug, "form.schema.json");
  if (!fs.existsSync(file)) return null;
  const raw = JSON.parse(fs.readFileSync(file, "utf8"));
  return validateFormSchema(raw);
}

/** Resolve a brand asset path safely (logo etc.) for streaming. */
export function brandAssetPath(slug: string, file: string): string | null {
  if (!/^[a-z0-9-_]+$/.test(slug) || !/^[a-zA-Z0-9._-]+$/.test(file)) return null;
  const p = path.join(CLIENTS_DIR, slug, "brand", file);
  return fs.existsSync(p) ? p : null;
}
