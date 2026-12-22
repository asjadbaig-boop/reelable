// Which setting belongs where. Names only, never a value.

export const R2_NAMES = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"];
/** Everything the web app needs, on this computer and in Vercel. */
export const WEB_NAMES = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", ...R2_NAMES];
export const AI_KEYS = ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"];
/** Only the editor (the worker) uses these. They never go to Vercel. */
export const EDITOR_ONLY = ["SUPABASE_SECRET_KEY", ...AI_KEYS];

/** What is wrong with the settings in Vercel, in plain sentences. An empty list = all is well. */
export function vercelProblems(env: Record<string, string | undefined>): string[] {
  const missing = WEB_NAMES.filter((n) => !env[n]?.trim()), wrong = EDITOR_ONLY.filter((n) => env[n]), where = "in Vercel under Environment Variables, then deploy again.";
  return [
    ...(missing.length ? [`Missing: ${missing.join(", ")}. Add ${missing.length > 1 ? "them" : "it"} ${where}`] : []),
    ...(wrong.length ? [`Must not be in Vercel, because only the editor on your own computer uses ${wrong.length > 1 ? "them" : "it"}: ${wrong.join(", ")}. Delete ${wrong.length > 1 ? "them" : "it"} ${where}`] : []),
  ];
}
