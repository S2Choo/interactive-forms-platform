import { beforeAll, describe, expect, it } from "vitest";

beforeAll(() => {
  // Test-only key (64 hex chars) — never a real production key.
  process.env.FIELD_ENCRYPTION_KEY = "a".repeat(64);
});

describe("field encryption", () => {
  it("round-trips a value", async () => {
    const { encryptValue, decryptValue } = await import("../lib/crypto");
    const ct = encryptValue("123-45-6789");
    expect(ct).toMatch(/^enc:v1:/);
    expect(ct).not.toContain("123-45-6789");
    expect(decryptValue(ct)).toBe("123-45-6789");
  });

  it("produces unique ciphertexts per call (random IV)", async () => {
    const { encryptValue } = await import("../lib/crypto");
    expect(encryptValue("same")).not.toBe(encryptValue("same"));
  });

  it("rejects tampered ciphertext (GCM auth)", async () => {
    const { encryptValue, decryptValue } = await import("../lib/crypto");
    const ct = encryptValue("secret");
    const tampered = ct.slice(0, -4) + (ct.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect(() => decryptValue(tampered)).toThrow();
  });

  it("encrypts only sensitive fields, decrypts all", async () => {
    const { encryptSensitive, decryptAnswers, isEncrypted } = await import("../lib/crypto");
    const answers = { name: "Pat", ssn_last4: "6789", budget: "$50,000" };
    const stored = encryptSensitive(answers, new Set(["ssn_last4", "budget"]));
    expect(stored.name).toBe("Pat");
    expect(isEncrypted(stored.ssn_last4)).toBe(true);
    expect(isEncrypted(stored.budget)).toBe(true);
    expect(decryptAnswers(stored)).toEqual(answers);
  });

  it("refuses a malformed key", async () => {
    const { encryptValue } = await import("../lib/crypto");
    const orig = process.env.FIELD_ENCRYPTION_KEY;
    process.env.FIELD_ENCRYPTION_KEY = "tooshort";
    expect(() => encryptValue("x")).toThrow(/64 hex/);
    process.env.FIELD_ENCRYPTION_KEY = orig;
  });
});

describe("tokens", () => {
  it("hashes deterministically, never stores raw", async () => {
    const { createRawToken, hashToken } = await import("../lib/tokens");
    const raw = createRawToken();
    expect(raw.length).toBeGreaterThanOrEqual(42);
    expect(hashToken(raw)).toBe(hashToken(raw));
    expect(hashToken(raw)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(raw)).not.toContain(raw);
  });

  it("expiry is in the future", async () => {
    const { tokenExpiry } = await import("../lib/tokens");
    expect(tokenExpiry().getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 3600 * 1000);
  });
});
