// The logged-in user. Everything goes to Supabase as this user, so the rules in the database decide what can be seen.
import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cookieOptions } from "./cookies.ts";

export async function openDatabase() {
  const jar = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions, cookies: {
      getAll: () => jar.getAll(),
      // A page cannot write cookies. proxy.ts has already done it before the page.
      setAll: (all) => { try { for (const c of all) jar.set(c.name, c.value, c.options); } catch { /* see above */ } },
    },
  });
}

/** Who is asking, checked by the signature of the login. Null = not logged in. */
export const visitor = cache(async () => {
  const db = await openDatabase(), { data } = await db.auth.getClaims();
  return data?.claims ? { id: data.claims.sub, email: data.claims.email ?? "", db } : null;
});
/** For pages and actions: whoever is not logged in goes to the login page. */
export const me = async () => (await visitor()) ?? redirect("/login");

type Answer<T> = { data: T; error: { message: string; code?: string } | null };
/** The data of an answer from Supabase, or an error that the page with "Try again" shows. */
export async function must<T>(what: string, question: PromiseLike<Answer<T>>): Promise<NonNullable<T>> {
  const { data, error } = await question;
  if (error || data === null) throw new Error(`Supabase failed at "${what}": ${error?.message ?? "no answer"}`);
  return data as NonNullable<T>;
}
/** The functions in the database raise plain sentences (code P0001). Everything else is not for the user. */
export const plainError = (error: { message: string; code?: string }) => error.code === "P0001" ? error.message : "This could not be saved right now. Please try again in a minute.";
