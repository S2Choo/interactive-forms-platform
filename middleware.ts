/**
 * Middleware: custom-domain tenant routing + auth gate for /admin and /dashboard.
 *
 * Auth here checks "has a valid session" (and refreshes it); ROLE enforcement
 * happens server-side in the /admin and /dashboard layouts (requireOperator /
 * requireClientUser) — middleware can't query the app_users table cheaply.
 */
import { NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

const DOMAIN_MAP: Record<string, string> = {
  "forms.lostpizzaco.com": "lost-pizza-co",
};

const PROTECTED_PREFIXES = ["/admin", "/dashboard"];

export async function middleware(req: NextRequest) {
  const host = req.headers.get("host")?.toLowerCase().split(":")[0] ?? "";
  const slug = DOMAIN_MAP[host];
  const { pathname } = req.nextUrl;

  // Custom domain: serve that client's form at "/" (secure /s/* links still work).
  if (slug && pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = `/f/${slug}`;
    return NextResponse.rewrite(url);
  }

  const needsAuth = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!needsAuth) return NextResponse.next();

  // Supabase not configured (local demo) — protected areas are unavailable.
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return NextResponse.redirect(new URL("/login?unconfigured=1", req.url));
  }

  let res = NextResponse.next({ request: req });
  const supa = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          cookiesToSet.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: { user } } = await supa.auth.getUser();
  if (!user) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
