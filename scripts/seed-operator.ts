/**
 * One-time seed: create the operator (admin) account.
 * Usage: npx tsx scripts/seed-operator.ts <email>
 * Prints a temporary password ONCE — change it after first login.
 * Requires NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in env (.env.local).
 */
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error("Usage: npx tsx scripts/seed-operator.ts <email>");
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY first (see .env.example).");
    process.exit(1);
  }
  const db = createClient(url, key, { auth: { persistSession: false } });

  const tempPassword = crypto.randomBytes(10).toString("base64url") + "!3b";
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
  });
  if (error || !data.user) {
    console.error("Auth user creation failed:", error?.message);
    process.exit(1);
  }
  const { error: mapErr } = await db.from("app_users").insert({
    id: data.user.id,
    email,
    role: "operator",
    client_id: null,
  });
  if (mapErr) {
    console.error("app_users insert failed:", mapErr.message);
    process.exit(1);
  }
  console.log(`Operator account created: ${email}`);
  console.log(`Temporary password (change after first login): ${tempPassword}`);
}

main();
