// Runs before every page: keeps the login fresh, and sends everyone without a login to the login page.
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions } from "./lib/cookies.ts";

export async function proxy(request: NextRequest) {
  let answer = NextResponse.next({ request });
  const fresh: Record<string, string> = {};
  const db = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions, cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(all, headers) {
        for (const c of all) request.cookies.set(c.name, c.value);
        answer = NextResponse.next({ request });
        for (const c of all) answer.cookies.set(c.name, c.value, c.options);
        for (const [k, v] of Object.entries(Object.assign(fresh, headers))) answer.headers.set(k, v);
      },
    },
  });
  // Nothing may come between opening the client and this line, or people are logged out at random.
  const { data } = await db.auth.getClaims();
  const { pathname, search } = request.nextUrl, login = pathname === "/login";
  if (data?.claims || login) return answer;

  const refusal = pathname.startsWith("/api/") ? NextResponse.json({ error: "Please log in again." }, { status: 401 })
    : NextResponse.redirect(new URL(`/login${pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`}`, request.url));
  for (const c of answer.cookies.getAll()) refusal.cookies.set(c);
  for (const [k, v] of Object.entries(fresh)) refusal.headers.set(k, v);
  return refusal;
}

export const config = { matcher: ["/((?!_next/static|_next/image|icon.svg|favicon.ico).*)"] };
