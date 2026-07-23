/**
 * Rate limiting (Upstash Redis, sliding windows) + Turnstile verification.
 * Both degrade gracefully when unconfigured (local dev): allow, but log once.
 * In production the security review confirms env vars are present.
 */
import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const configured = () =>
  !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN;

let hourly: Ratelimit | null = null;
let daily: Ratelimit | null = null;

function limiters() {
  if (!hourly) {
    const redis = Redis.fromEnv();
    hourly = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(5, "1 h"), prefix: "rl:submit:h" });
    daily = new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(30, "24 h"), prefix: "rl:submit:d" });
  }
  return { hourly: hourly!, daily: daily! };
}

/** Returns true when the request is allowed. */
export async function allowSubmission(ip: string): Promise<boolean> {
  if (!configured()) {
    console.warn("[ratelimit] not configured — allowing (dev mode)");
    return true;
  }
  const { hourly, daily } = limiters();
  const [h, d] = await Promise.all([hourly.limit(ip), daily.limit(ip)]);
  return h.success && d.success;
}

/** Verifies a Cloudflare Turnstile token server-side. */
export async function verifyTurnstile(token: string, ip?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.warn("[turnstile] not configured — allowing (dev mode)");
    return true;
  }
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    const data = (await res.json()) as { success?: boolean };
    return !!data.success;
  } catch (e) {
    // Fail-open on Cloudflare outage would admit bots; fail-closed blocks humans.
    // Choose fail-closed: submissions are retryable, and outages are brief.
    console.error("[turnstile] verify error:", e instanceof Error ? e.message : e);
    return false;
  }
}
