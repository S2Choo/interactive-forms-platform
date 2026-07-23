/**
 * Field-level encryption for sensitive answers (SSN, financials, DOB...).
 * AES-256-GCM; key from FIELD_ENCRYPTION_KEY (64 hex chars = 32 bytes).
 * Ciphertext format: "enc:v1:<iv b64>:<authTag b64>:<ciphertext b64>"
 *
 * DB compromise alone yields ciphertext for these fields; decryption happens
 * only server-side (dashboard detail view, PDF generation).
 */
import "server-only";
import crypto from "crypto";

const PREFIX = "enc:v1:";

function key(): Buffer {
  const hex = process.env.FIELD_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("FIELD_ENCRYPTION_KEY must be 64 hex chars (openssl rand -hex 32)");
  }
  return Buffer.from(hex, "hex");
}

export function encryptValue(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

export function isEncrypted(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(PREFIX);
}

export function decryptValue(payload: string): string {
  if (!isEncrypted(payload)) throw new Error("not an encrypted payload");
  const [ivB64, tagB64, ctB64] = payload.slice(PREFIX.length).split(":");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
}

/** Encrypt the values of sensitive fields in an answers object (non-destructive). */
export function encryptSensitive(
  answers: Record<string, unknown>,
  sensitiveIds: Set<string>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(answers)) {
    out[k] =
      sensitiveIds.has(k) && v !== undefined && v !== null
        ? encryptValue(typeof v === "string" ? v : JSON.stringify(v))
        : v;
  }
  return out;
}

/** Decrypt any encrypted values in an answers object (server-side views only). */
export function decryptAnswers(answers: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(answers)) {
    out[k] = isEncrypted(v) ? decryptValue(v) : v;
  }
  return out;
}
