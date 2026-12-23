// npm run worker: takes reels from the queue of the web app, on this computer or online, and makes them here, one after the other.
import { createClient } from "@supabase/supabase-js";
import { fork, spawn } from "node:child_process";
import { closeSync, createWriteStream, existsSync, openAsBlob, openSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { guess, percent, STEPS, stepSeconds, watchKey, type Reel, type Step } from "../../shared/reels.ts";
import { AI_KEYS } from "../../shared/settings.ts";
import { openStorage } from "../../shared/storage.ts";
import { saveJson } from "./assets.ts";
import { writeWords } from "./captions.ts";
import { probe } from "./ffmpeg.ts";
import { endJob, settingsFor, TMP, type Order, type Report } from "./job.ts";
import { explain, listTimes, Plain, stopwatch, type Cost } from "./plain.ts";
import type { State } from "./reel.ts";

const root = path.join(import.meta.dirname, "../..");
if (existsSync(path.join(root, ".env.local"))) process.loadEnvFile(path.join(root, ".env.local"));
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY is missing in .env.local.");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }), storage = openStorage();

/** No reel needs longer. Then something hangs. */
const LONGEST = 30 * 60_000;
/** Days without use after which the working files on this computer go. Corrections stay possible, they only take longer then. */
const LOCAL_DAYS = 3;
const TRIES = 3, DAY = 86_400_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const days = (name: string, usual: number) => {
  const n = Number(process.env[name] || usual);
  if (!(n >= 1)) throw new Error(`${name} must be a number of days, 1 or more.`);
  return n;
};

/** One question to Supabase. Asked again only when waiting can help. */
async function ask<T>(what: string, question: () => PromiseLike<{ data: T | null; error: { message: string; code?: string } | null; status: number }>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const { data, error, status } = await question();
    if (!error) return data as T;
    if ((status >= 400 && status < 500 && status !== 429) || attempt === 8) {
      const missing = error.code === "PGRST205" || error.code === "PGRST202" || error.code === "42P01";
      throw new Error(missing ? "Something is missing in the database. Run the files in supabase/migrations in the SQL Editor of Supabase first, in the order of their numbers." : `Supabase failed at "${what}" (${status || "no connection"}): ${error.message}`);
    }
    await wait(Math.min(30_000, 500 * 2 ** attempt));
  }
}

/** The job was given to someone else, or the worker is being stopped. Neither is a mistake of the job. */
class Lost extends Error {}
class Stopped extends Error {}

/** A broken connection goes on where it stopped. A file that is already here is not loaded again. */
async function download(from: string, file: string, signal: AbortSignal, progress: (part: number) => void = () => {}) {
  if (existsSync(file)) return;
  const size = await storage.size(from), part = `${file}.part`;
  const gone = () => new Plain("The files of this reel are not there any more. Please make a new reel.");
  if (size === null) throw gone();
  await rm(part, { force: true });
  for (let have = 0, attempt = 1; have < size; attempt++) {
    try {
      const r = await storage.read(from, have);
      if (!r.body || r.status === 404) throw gone();
      await pipeline(Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]), async function* (chunks: AsyncIterable<Buffer>) {
        for await (const c of chunks) { have += c.length; progress(have / size); yield c; }
      }, createWriteStream(part, { flags: have ? "a" : "w" }), { signal });
    } catch (e) {
      if (signal.aborted || e instanceof Plain || attempt === 5) throw e;
      await wait(1000 * 2 ** attempt);
    }
    // What was on its way when the connection broke may not have been written.
    have = existsSync(part) ? (await stat(part)).size : 0;
  }
  await rename(part, file);
}

/** Everything a job needs, in its folder. For corrections the database is the truth, and missing files come back from the bucket. */
async function fillFolder(reel: Reel, dir: string, signal: AbortSignal, progress: (part: number) => void) {
  const file = (...p: string[]) => path.join(dir, ...p), ending = (k: string) => k.split(".").at(-1)!;
  await mkdir(file("assets/originals"), { recursive: true });
  const { business_name: businessName, phone, address, price, offer } = reel;
  await saveJson(file("assets/brand.json"), { businessName, price, offer, phone, address });
  if (reel.job === "full") {
    if (!reel.raw_key) throw new Plain("The video of this reel is not there any more. Please make a new reel.");
    await download(reel.raw_key, file(`raw.${ending(reel.raw_key)}`), signal, progress);
  } else {
    const state = reel.state as State;
    await saveJson(file("state.json"), state); await saveJson(file("edit.json"), reel.edit);
    await writeFile(file("words.txt"), writeWords(state.words.map((w, i) => ({ ...w, text: reel.texts[i].replace(/\s+/g, " ") })), reel.id));
    if (!reel.cut_key && !existsSync(file("cut.mp4"))) throw new Plain("The files of this reel are not there any more. Please make a new reel.");
    await download(reel.cut_key ?? "", file("cut.mp4"), signal, progress);
  }
  for (const [k, name] of [[reel.logo_key, "logo"], ...reel.photo_keys.map((k, i) => [k, `photo-${i + 1}`])]) if (k) await download(k, file("assets/originals", `${name}.${ending(k)}`), signal);
}

/** Runs the job in its own process, which can be stopped completely together with its FFmpeg and Chrome. */
async function runChild(order: Order, id: string, signal: AbortSignal, on: { step: (step: Step, part: number) => void; paid: (c: Cost) => void; ready: (file: string) => void }): Promise<Extract<Report, { done: unknown }>["done"]> {
  // Its temporary files get their own place, so nothing stays behind when it is stopped in the middle.
  const tmp = await mkdtemp(path.join(os.tmpdir(), `${TMP}${process.pid}-${id}-`)), log = openSync(path.join(order.dir, "log.txt"), "a");
  try {
    return await new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const child = fork(path.join(import.meta.dirname, "job.ts"), { detached: true, env: { ...settingsFor(order.job, process.env), TMPDIR: tmp }, stdio: ["ignore", log, log, "ipc"] });
      const kill = () => endJob(child.pid!, tmp);
      signal.addEventListener("abort", kill);
      child.on("message", (r: Report) => {
        if ("step" in r) on.step(...r.step); else if ("paid" in r) on.paid(r.paid); else if ("ready" in r) on.ready(r.ready);
        else if ("done" in r) resolve(r.done); else reject(Object.assign(new Error(r.failed.text), r));
      });
      child.on("error", reject);
      child.on("exit", (code, by) => { kill(); signal.removeEventListener("abort", kill); reject(signal.aborted ? signal.reason : new Error(`The job ended by itself (${by ?? code}).`)); });
      child.send(order);
    });
  } finally { closeSync(log); await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {}); }
}

/** The reel that is being made needs the internet right now. What can wait lets it go first. */
let needsInternet = () => false;

async function make(reel: Reel, stop: AbortController) {
  const id = reel.id.slice(0, 8), say = (text: string) => console.log(`[${id}] ${text}`), full = reel.job === "full", began = Date.now(), claim = reel.claim!;
  const dir = path.join(root, "out/web", reel.id), file = (name: string) => path.join(dir, name), folder = `${reel.owner_id}/reels/${reel.id}/`;
  say(`${full ? "New reel" : "Corrections"} started${reel.attempts > 1 ? ` (try ${reel.attempts})` : ""}.`);

  // How far it is. Steps that cannot say so move on slowly by themselves, because a bar that stands still looks broken.
  let step: Step = "files", part = 0, since = Date.now(), shown = 0, over = false, seconds = full ? null : reel.video_seconds;
  const watch = stopwatch<Step>("files");
  const go = (s: Step, p = 0) => { if (s !== step) { step = s; since = Date.now(); watch.to(s); say(STEPS[s].label); } part = p; };
  const progress = () => shown = Math.max(shown, percent(step, part || guess((Date.now() - since) / 1000, stepSeconds(step, seconds)), reel.job, seconds));
  const beats = (async () => {
    while (!over) {
      const { data, error } = await db.rpc("beat", { p_claim: claim, p_step: step, p_progress: progress() });
      if (!error && data === false && !over) stop.abort(new Lost());
      await wait(2000);
    }
  })();
  const longest = setTimeout(() => stop.abort(new Plain("Making this reel took far too long, so it was stopped. Press Retry.")), LONGEST);
  /** Changes the reel only while it is still ours. */
  const change = async (values: object) => {
    const mine = await ask("save the reel", () => db.from("reels").update(values).eq("id", reel.id).eq("claim", claim).select("id"));
    if (!mine.length) throw new Lost();
  };
  const save = (values: object) => change({ claim: null, step: "", ...values });

  let inr = 0;
  const bills: Promise<unknown>[] = [];
  const paid = (c: Cost) => {
    inr += c.inr;
    say(`  AI: ${c.what.replace(/ \(\d+ in.*/, "")}, ${c.service}, ${c.seconds ?? "?"} s, Rs ${c.inr.toFixed(2)}${c.note ? ` - ${c.note}` : ""}`);
    bills.push(ask("save the cost", () => db.from("cost_logs").insert({ owner_id: reel.owner_id, reel_id: reel.id, service: c.service, what: c.what, cost_inr: c.inr, seconds: c.seconds ?? null, note: c.note ?? "" }))
      .catch((e) => say(`The cost of ${c.what} (Rs ${c.inr.toFixed(2)}) could not be saved: ${e.message}`)));
  };
  // A new name each time, so no phone shows an old version from its memory.
  const v = claim.slice(0, 8), to = { "reel.mp4": `${folder}full-${v}.mp4`, "thumb.jpg": `${folder}thumb-${v}.jpg`, "before.mp4": `${folder}before.mp4`, "watch.mp4": "" };
  to["watch.mp4"] = watchKey(to["reel.mp4"])!;
  /** Each file is sent as soon as it is finished, while the rest is still being made. */
  const sending = new Map<string, Promise<void>>();
  let sent = 0, all = 0;
  // Cutting and drawing happen on this computer alone.
  needsInternet = () => !over && (sent < all || (step !== "cutting" && step !== "drawing"));
  const send = (name: string) => {
    const begun = sending.get(name);
    if (begun) return begun;
    const work = (async () => {
      all += (await stat(file(name))).size;
      await storage.put(to[name as keyof typeof to], await openAsBlob(file(name)), name.endsWith(".jpg") ? "image/jpeg" : "video/mp4", (n) => { sent += n; if (step === "saving") go("saving", sent / all); });
    })();
    // Waited for at the end. Until then a broken connection must not end the program.
    work.catch(() => {}); sending.set(name, work);
    return work;
  };
  try {
    await fillFolder(reel, dir, stop.signal, (p) => go("files", p));
    // From now on the page can say how long this takes. A video that cannot be opened is refused by the job, with a reason.
    if (full) { seconds = await probe(file(`raw.${reel.raw_key!.split(".").at(-1)}`)).then((p) => p.duration, () => null); if (seconds) await change({ video_seconds: seconds }); }
    const done = await runChild({ job: reel.job, dir, music: reel.music_on, template: reel.template, early: true }, id, stop.signal, { step: go, paid, ready: (name) => { if (name in to) void send(name); } });

    go("saving", all ? sent / all : 0);
    await Promise.all((["watch.mp4", "thumb.jpg", "reel.mp4", ...(full ? ["before.mp4"] : [])]).map(send));
    stop.signal.throwIfAborted();
    const state: State = JSON.parse(await readFile(file("state.json"), "utf8")), edit = JSON.parse(await readFile(file("edit.json"), "utf8"));
    await Promise.all(bills);
    await save({ status: "done", progress: 100, error: "", finished_at: new Date(), reel_key: to["reel.mp4"], thumb_key: to["thumb.jpg"], notes: done.notes, music_credit: done.credit,
      video_seconds: done.seconds, work_seconds: Math.round((Date.now() - began) / 1000), ...(full && { state, edit, texts: state.words.map((w) => w.text), before_key: to["before.mp4"] }) });
    say(`Done in ${Math.round((Date.now() - began) / 1000)} s (${listTimes(watch.all())}). AI cost of this run: Rs ${inr.toFixed(2)}.`);
  } catch (e) {
    over = true;
    const why = stop.signal.aborted ? stop.signal.reason : e;
    if (why instanceof Lost) { say("This reel was taken over or removed, so it was stopped here."); return; }
    await Promise.all(bills);
    if (why instanceof Stopped) { await save({ status: "queued", attempts: reel.attempts - 1, progress: 0, run_after: new Date() }).catch(() => {}); say("Given back. It starts again when the editor is back."); return; }
    if (existsSync(dir)) await writeFile(file("log.txt"), `\n${new Date().toISOString()} ${why instanceof Error ? why.stack : why}\n`, { flag: "a" });
    const { text, retryIn }: ReturnType<typeof explain> = why?.failed ?? explain(why), again = retryIn !== null && reel.attempts < TRIES;
    say(`Stopped: ${text}${again ? ` Trying again in ${retryIn} s.` : ""} Details: ${path.relative(process.cwd(), file("log.txt"))}`);
    await save({ status: again ? "queued" : "failed", progress: 0, error: text, run_after: new Date(Date.now() + (retryIn ?? 0) * 1000), finished_at: again ? null : new Date() })
      .catch((x) => { if (!(x instanceof Lost)) say(x.message); });
    return;
  } finally { over = true; clearTimeout(longest); await beats; }

  // The owner already has the reel, so nothing here may turn it into a failure.
  try {
    for (const old of [reel.reel_key, watchKey(reel.reel_key), reel.thumb_key]) if (old) await storage.remove(old);
  } catch (e) { say(`The reel is fine, but its old version could not be deleted: ${e instanceof Error ? e.message : e}`); }
  if (full) keepCut(reel);
}

/**
 * Stores the cut video online as well. It is large, and only needed when the folder on this computer gets lost.
 * So nobody waits for it: it travels beside the next reels, one after the other. What did not arrive is sent again by tidy().
 */
let keeping = Promise.resolve();
function keepCut({ id, owner_id }: Pick<Reel, "id" | "owner_id">) {
  const to = `${owner_id}/reels/${id}/cut.mp4`, file = path.join(root, "out/web", id, "cut.mp4");
  keeping = keeping.then(async () => {
    const wanted = await ask("look for a cut video", () => db.from("reels").select("id").eq("id", id).is("cut_key", null).is("files_deleted_at", null));
    if (!wanted.length || !existsSync(file)) return;
    await storage.put(to, await openAsBlob(file), "video/mp4", undefined, async () => { while (needsInternet()) await wait(500); });
    // Deleted by its owner in the meantime? Then this file has to go too.
    if (!(await ask("save the cut", () => db.from("reels").update({ cut_key: to }).eq("id", id).select("id"))).length) await storage.remove(to);
  }).catch((e) => console.log(`[${id.slice(0, 8)}] The reel is fine, but its cut video could not be stored online yet, next try within an hour: ${e instanceof Error ? e.message : e}`));
}

/** What an editor that crashed could not clean up by itself. The number in the name says which one it was. */
async function sweep() {
  for (const name of await readdir(os.tmpdir())) {
    const pid = name.startsWith(TMP) ? Number(name.slice(TMP.length).split("-")[0]) : 0;
    if (!pid) continue;
    try { process.kill(pid, 0); } catch { await rm(path.join(os.tmpdir(), name), { recursive: true, force: true }); }
  }
}

/** Once an hour: old files go, from the bucket and from this computer. Finished reels stay. */
async function tidy() {
  const before = (n: number) => new Date(Date.now() - n * DAY).toISOString(), ended = ["done", "failed"], some = "id, owner_id, raw_key, reel_key, thumb_key", folder = (r: { id: string; owner_id: string }) => `${r.owner_id}/reels/${r.id}/`;
  const local = (id: string) => path.join(root, "out/web", id);
  const clean = async (what: string, rows: Pick<Reel, "id" | "owner_id" | "raw_key" | "reel_key" | "thumb_key">[], work: (r: (typeof rows)[number]) => Promise<unknown>) => {
    for (const r of rows) await work(r).then(() => console.log(`[${r.id.slice(0, 8)}] ${what}`), (e) => console.log(`[${r.id.slice(0, 8)}] Cleaning up failed, next try in an hour: ${e.message}`));
  };
  const change = (r: { id: string }, values: object) => ask("clean up", () => db.from("reels").update(values).eq("id", r.id).in("status", ended).select("id"));
  // The file goes first. When that fails, its name is still in the table for the next hour.
  await clean("Raw video deleted.", await ask("old raw videos", () => db.from("reels").select(some).not("raw_key", "is", null).in("status", ended).lt("submitted_at", before(days("RAW_RETENTION_DAYS", 7))).limit(100)), async (r) => {
    await storage.remove(r.raw_key!); await rm(path.join(local(r.id), `raw.${r.raw_key!.split(".").at(-1)}`), { force: true });
    await change(r, { raw_key: null });
  });
  await clean("Cut video and pictures deleted, only the finished reel stays.", await ask("old cut videos", () => db.from("reels").select(some).is("files_deleted_at", null).in("status", ended).lt("submitted_at", before(days("CUT_RETENTION_DAYS", 30))).limit(100)), async (r) => {
    // Everything in its folder, so a picture that was uploaded and then not used goes too.
    for (const k of await storage.list(folder(r))) if (![r.reel_key, watchKey(r.reel_key), r.thumb_key].includes(k)) await storage.remove(k);
    await rm(local(r.id), { recursive: true, force: true });
    await change(r, { raw_key: null, logo_key: null, cut_key: null, before_key: null, photo_keys: [], files_deleted_at: new Date() });
  });
  await clean("Upload that was never sent deleted.", await ask("empty uploads", () => db.from("reels").select(some).eq("status", "uploading").lt("created_at", before(1)).limit(100)), async (r) => {
    for (const k of await storage.list(folder(r))) await storage.remove(k);
    await ask("clean up", () => db.from("reels").delete().eq("id", r.id).eq("status", "uploading").select("id"));
  });
  // Cut videos that did not get online, for example because the editor was stopped in the middle.
  for (const r of await ask("cut videos that are only here", () => db.from("reels").select("id, owner_id").not("state", "is", null).is("cut_key", null).is("files_deleted_at", null).limit(100))) if (existsSync(path.join(local(r.id), "cut.mp4"))) keepCut(r);
  // Working files on this computer. They come back from the bucket when they are needed again.
  for (const id of existsSync(path.join(root, "out/web")) ? await readdir(path.join(root, "out/web")) : []) {
    const used = await stat(path.join(local(id), "log.txt")).catch(() => null);
    if (!used || Date.now() - used.mtimeMs < LOCAL_DAYS * DAY) continue;
    const [r] = await ask("look for a reel", () => db.from("reels").select("status, cut_key, state, files_deleted_at").eq("id", id)) as Reel[];
    // Never before its cut video is online, because then it could not be corrected any more.
    if (r && (!ended.includes(r.status) || (r.state && !r.cut_key && !r.files_deleted_at && existsSync(path.join(local(id), "cut.mp4"))))) continue;
    await rm(local(id), { recursive: true, force: true });
  }
}

/** When stopping began, 0 = not stopping. */
let stopping = 0, current: AbortController | null = null, working: Promise<void> | null = null;
async function goodbye() {
  // "npm run" passes Ctrl+C on, so the same one arrives twice. Only a later one means "at once".
  if (stopping) { if (Date.now() - stopping > 1000) process.exit(1); return; }
  stopping = Date.now();
  console.log("\nThe editor is stopping ...");
  current?.abort(new Stopped());
  await working?.catch(() => {});
  // Not seen for a long time = offline at once, not only after a while.
  await Promise.race([db.from("worker_status").update({ last_seen_at: new Date(0) }).eq("id", "editor"), wait(3000)]);
  process.exit(0);
}

/**
 * Keeps a Mac awake until this program ends. The screen may go dark, but closing the lid still sends a laptop to sleep.
 * "npm run worker" asks for it. A server does not fall asleep, so there is nothing to do on other systems.
 */
function stayAwake() {
  if (process.platform !== "darwin") return;
  spawn("caffeinate", ["-i", "-s", "-w", String(process.pid)], { stdio: "ignore" })
    .on("spawn", () => console.log("This Mac stays awake until you stop the editor. Keep the lid open and the charger connected."))
    .on("error", (e) => console.log(`This Mac could not be kept awake (${e.message}). While it sleeps, reels wait.`));
}

async function main() {
  const limit = Number(process.env.DAILY_REEL_LIMIT || 10);
  if (!(Number.isInteger(limit) && limit >= 0 && limit <= 1000)) throw new Error("DAILY_REEL_LIMIT must be a whole number from 0 to 1000.");
  days("RAW_RETENTION_DAYS", 7); days("CUT_RETENTION_DAYS", 30);
  if (process.env.MOCK_AI !== "true") for (const k of AI_KEYS) if (!process.env[k]) throw new Error(`${k} is missing in .env.local. Or set MOCK_AI=true to try without costs.`);
  await ask("save the daily limit", () => db.from("settings").update({ daily_reel_limit: limit }).eq("id", true).select("id"));
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => void goodbye());
  // After the window was closed nobody can read the messages any more. That must not cut the goodbye short.
  for (const s of [process.stdout, process.stderr]) s.on("error", () => {});

  await sweep();
  // The same 45 seconds as in the database. An editor that was stopped properly is not found.
  const others = await ask("look for another editor", () => db.from("worker_status").select("id").gt("last_seen_at", new Date(Date.now() - 45_000).toISOString()));
  if (others.length) console.log('Another editor was online a moment ago. If "npm run dev" or "npm run worker" still runs in another window, stop it there with Ctrl+C. Two editors share the reels, and one with MOCK_AI=true gives them sample captions.');
  await ask("say hello", () => db.rpc("beat"));
  console.log(`The editor is online${process.env.MOCK_AI === "true" ? " with SAMPLE answers (MOCK_AI=true): nothing is paid, captions are sample words" : ""}. At most ${limit} new reels a day for each user. Ctrl+C stops it.`);
  if (process.argv.includes("--awake")) stayAwake();
  setInterval(() => void db.rpc("beat").then(() => {}, () => {}), 15_000);

  let cleaned = 0, connected = true;
  while (!stopping) {
    if (Date.now() - cleaned > 3_600_000) { cleaned = Date.now(); await tidy().catch((e) => console.log(e.message)); }
    const { data, error } = await db.rpc("claim_reel");
    if (!!error === connected) { connected = !error; console.log(error ? `No connection to Supabase, trying again (${error.message}).` : "Connected again."); }
    const reel = (data as Reel[] | null)?.[0];
    if (!reel || stopping) { await wait(3000); continue; }
    current = new AbortController();
    working = make(reel, current).catch((e) => console.log(e.message));
    await working; current = working = null;
  }
}
if (import.meta.main) main().catch((e) => { console.error(`\nThe editor could not start: ${e.message}`); process.exit(1); });
