// npm run check: looks whether everything is set up. Free, and it never shows a key.
import { createClient } from "@supabase/supabase-js";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { openStorage, R2_NAMES } from "../shared/storage.ts";

const file = path.join(import.meta.dirname, "../.env.local");
if (existsSync(file)) process.loadEnvFile(file);
const env = process.env, AI = ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"], DATA = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY"];
const SITE = env.APP_URL || "http://localhost:3000";

let wrong = 0;
const hide = (text: string) => [...AI, ...DATA.slice(1), ...R2_NAMES].reduce((t, n) => env[n] && env[n].length > 8 ? t.replaceAll(env[n], "[hidden]") : t, text);
const say = (good: boolean, what: string, todo = "") => { if (!good) wrong++; console.log(`${good ? "  ok    " : "  TO DO "}${what}${good || !todo ? "" : `\n          ${todo}`}`); return good; };
/** One check. An unexpected error is a finding too, not the end. */
const look = async (what: string, todo: string, work: () => Promise<boolean | string>) => {
  try { const r = await work(); return say(r !== false, typeof r === "string" ? `${what}: ${r}` : what, todo); }
  catch (e) { return say(false, `${what}: ${hide(e instanceof Error ? (e.cause as Error | undefined)?.message ?? e.message : String(e))}`, todo); }
};
const get = (url: string, headers: Record<string, string>, more: RequestInit = {}) => fetch(url, { ...more, headers, signal: AbortSignal.timeout(20_000) });

console.log("\nSettings in .env.local");
for (const n of [...DATA, ...R2_NAMES, ...AI]) if (!env[n]) say(false, `${n} is empty.`);
if (!wrong) say(true, "all values are there");
if (env.MOCK_AI === "true") console.log("        MOCK_AI is true: reels get sample captions, nothing is paid.");

console.log("\nThis computer");
await look("FFmpeg", "Install it with: brew install ffmpeg-full   and set FFMPEG_PATH and FFPROBE_PATH.", async () => {
  const run = promisify(execFile), { stdout } = await run(env.FFMPEG_PATH || "ffmpeg", ["-hide_banner", "-filters"]);
  await run(env.FFPROBE_PATH || "ffprobe", ["-version"]);
  return / zscale /.test(stdout) || (console.log("        This FFmpeg cannot read iPhone HDR colours."), false);
});

console.log("\nSupabase");
if (DATA.every((n) => env[n])) {
  const [url, open, secret] = DATA.map((n) => env[n]!), db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  let closed = false, email = false, users = 0, confirmed = 0;
  const publicKey = await look("the publishable key works", "Supabase > Project Settings > API Keys: copy the publishable key again.", async () => {
    const r = await get(`${url}/auth/v1/settings`, { apikey: open }), s = r.ok ? await r.json() : {}; closed = s.disable_signup === true; email = s.external?.email === true; return r.ok;
  });
  const secretKey = await look("the secret key works", "Supabase > Project Settings > API Keys: copy the secret key again.", async () => { const { data, error } = await db.auth.admin.listUsers({ perPage: 100 }); if (error) throw error; users = data.users.length; confirmed = data.users.filter((u) => u.email_confirmed_at).length; return true; });
  if (publicKey) {
    say(closed, "nobody can sign up by themselves", 'Supabase > Authentication > Sign In / Providers: turn off "Allow new users to sign up".');
    say(email, "login by email is on", 'Supabase > Authentication > Sign In / Providers: turn Email on again. Only "Allow new users to sign up" must be off.');
  }
  if (secretKey) {
    say(confirmed > 0, "there is a user who can log in", users ? 'The user is not confirmed. Supabase > Authentication > Users: delete the user and add it again with "Auto Confirm User" ticked.'
      : 'Supabase > Authentication > Users > Add user > Create new user. Tick "Auto Confirm User".');
    await look("the tables are there", "Supabase > SQL Editor > New query: paste supabase/migrations/0001_reels.sql and press Run.", async () => {
      for (const t of ["businesses", "reels", "cost_logs", "worker_status", "settings"]) if ((await db.from(t).select("id").limit(1)).error) return false;
      return true;
    });
  }
}

console.log("\nCloudflare R2");
if (R2_NAMES.every((n) => env[n])) {
  const store = openStorage(), name = `setup-check/${Date.now()}.txt`;
  const works = await look(`the bucket "${env.R2_BUCKET}" can be read and written`, 'Check R2_BUCKET, and that the R2 token has "Object Read & Write" for this bucket.', async () => {
    await store.put(name, new Blob(["hello"]), "text/plain");
    const good = await (await store.read(name)).text() === "hello"; await store.remove(name); return good;
  });
  if (works) await look(`uploads from ${SITE} are allowed`, "Cloudflare > R2 > your bucket > Settings > CORS Policy: paste the text from PROJECT.md.", async () => {
    const r = await get(await store.link(name, { method: "PUT" }), { origin: SITE, "access-control-request-method": "PUT", "access-control-request-headers": "content-type" }, { method: "OPTIONS" });
    return r.ok && [SITE, "*"].includes(r.headers.get("access-control-allow-origin") ?? "");
  });
}

console.log("\nAI services (free questions only)");
const answers = (what: string, name: string, ask: () => Promise<Response>, good = (r: Response) => r.ok) => env[name] ? look(what, `Check ${name}.`, async () => { const r = await ask(); return good(r) || Promise.reject(new Error(`it answered ${r.status}`)); }) : null;
for (const m of new Set([env.GEMINI_MODEL || "gemini-3.8-flash", env.GEMINI_BACKUP_MODEL || "gemini-3.6-flash"]))
  await answers(`Gemini, ${m}`, "GEMINI_API_KEY", () => get(`https://generativelanguage.googleapis.com/v1beta/models/${m}`, { "x-goog-api-key": env.GEMINI_API_KEY! }));
const claude = env.CLAUDE_MODEL || "claude-sonnet-5-6";
await answers(`Claude, ${claude}`, "ANTHROPIC_API_KEY", () => get(`https://api.anthropic.com/v1/models/${claude}`, { "x-api-key": env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" }));
// Without a sound file nothing is written down and nothing is paid. A wrong key is refused before that is noticed.
await answers("Sarvam", "SARVAM_API_KEY", () => get("https://api.sarvam.ai/speech-to-text", { "api-subscription-key": env.SARVAM_API_KEY! }, { method: "POST", body: new FormData() }), (r) => r.status === 400 || r.status === 422);

console.log(wrong ? `\n${wrong} thing${wrong === 1 ? "" : "s"} to do. Then run npm run check again.\n` : "\nEverything is ready. Start with: npm run dev\n");
process.exit(wrong ? 1 : 0);
