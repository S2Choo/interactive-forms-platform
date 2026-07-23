/**
 * Host-header tenant routing: custom client domains (forms.lostpizzaco.com)
 * rewrite to the path-based form route. The DOMAIN_MAP is duplicated here
 * (middleware runs on the edge and cannot read the filesystem).
 *
 * Auth guards for /admin and /dashboard are added in Phase 5.
 */
import { NextRequest, NextResponse } from "next/server";

const DOMAIN_MAP: Record<string, string> = {
  "forms.lostpizzaco.com": "lost-pizza-co",
};

export function middleware(req: NextRequest) {
  const host = req.headers.get("host")?.toLowerCase().split(":")[0] ?? "";
  const slug = DOMAIN_MAP[host];
  const { pathname } = req.nextUrl;

  // Custom domain: serve that client's form at "/" (and keep /s/* links working).
  if (slug && pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = `/f/${slug}`;
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
