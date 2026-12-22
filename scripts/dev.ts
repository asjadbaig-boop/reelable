// npm run dev: starts the web app and the editor (the worker) together. Ctrl+C stops both.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { parseEnv } from "node:util";
import { R2_NAMES } from "../shared/storage.ts";

const root = path.join(import.meta.dirname, ".."), file = path.join(root, ".env.local"), port = process.env.PORT || "3000";
const stop = (text: string): never => { console.error(`\n${text}`); process.exit(1); };
if (!existsSync(file)) stop("There is no .env.local yet. Copy .env.example to .env.local and fill it in.");
const saved: Record<string, string | undefined> = parseEnv(readFileSync(file, "utf8"));

/** The web app gets only what it needs. It never sees the secret key of the database or the AI keys. The same list goes into Vercel later. */
const WEB = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", ...R2_NAMES];
const web = Object.fromEntries(WEB.map((n) => [n, process.env[n] ?? saved[n]])), missing = WEB.filter((n) => !web[n]);
if (missing.length) stop(`Missing in .env.local: ${missing.join(", ")}`);
await new Promise<void>((ok) => { const s = createServer().once("error", () => stop(`Port ${port} is used by another program. Is the app already running in another window? Close it there first.`)).listen(Number(port), () => s.close(() => ok())); });

const own = Object.fromEntries(Object.entries(process.env).filter(([n]) => !(n in saved)));
// "localhost": only this computer can open the app, not everyone in the same Wi-Fi.
const children: ChildProcess[] = [
  spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "dev", "-p", port, "-H", "localhost"], { cwd: path.join(root, "web"), stdio: "inherit", env: { ...own, ...web, NEXT_TELEMETRY_DISABLED: "1" } as NodeJS.ProcessEnv }),
  spawn(process.execPath, [path.join(root, "worker/src/worker.ts")], { cwd: root, stdio: "inherit" }),
];
let left = children.length, ending = false;
// Ctrl+C reaches both programs by itself. Here we only wait until they have finished properly.
process.on("SIGINT", () => { ending = true; });
for (const s of ["SIGTERM", "SIGHUP"] as const) process.on(s, () => { ending = true; for (const c of children) c.kill(s); });
for (const c of children) c.on("exit", (code) => {
  if (!--left) process.exit(ending ? 0 : 1);
  if (!ending) { ending = true; console.error(`\nOne of the two programs ended by itself${code ? ` (${code})` : ""}, so the other one is stopped too. The reason is in the lines above.`); for (const o of children) if (o.exitCode === null) o.kill("SIGTERM"); }
});
setTimeout(() => { if (!ending) console.log(`\nOpen http://localhost:${port} in your browser. Ctrl+C in this window stops everything.\n`); }, 2500);
