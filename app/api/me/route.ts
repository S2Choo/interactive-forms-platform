/** Returns the signed-in user's role (for post-login redirect). Never PII beyond own email. */
import { NextResponse } from "next/server";
import { getProfile } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const p = await getProfile();
  if (!p) return NextResponse.json({ role: null }, { status: 401 });
  return NextResponse.json({ role: p.role, email: p.email });
}
