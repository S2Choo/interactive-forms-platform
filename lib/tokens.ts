/**
 * Secure view tokens: 256-bit random, only the SHA-256 hash is stored.
 * The raw token appears once — in the notification email link — and never again.
 */
import "server-only";
import crypto from "crypto";

export const TOKEN_TTL_DAYS = 30;

export function createRawToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function tokenExpiry(days = TOKEN_TTL_DAYS): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
