/** The login lies in cookies that no script on the page can read. The browser itself never talks to Supabase. */
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const };
