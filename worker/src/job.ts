// One reel in its own process. The worker (worker.ts) starts it, and can stop it completely at any time.
// It only reads and writes files in the folder of the reel. It never gets the keys of the database or the bucket.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { LIMITS, type Template } from "../../shared/reels.ts";
import { AI_KEYS } from "../../shared/settings.ts";
import type { Edit } from "../../shared/plan.ts";
import { probe } from "./ffmpeg.ts";
import { creditFor } from "./music.ts";
import { explain, Plain, type Cost, type Listener } from "./plain.ts";
import { finishReel, makeReel, root } from "./reel.ts";
import { beforeVideo, lightVersion, readyPicture, thumbnail } from "./web-files.ts";

/** `early`: whoever gave the order wants to hear about each finished file at once. Without a `template` a reel keeps the one it has. */
export type Order = { job: "full" | "rerender"; dir: string; music: boolean; template?: Template; early?: boolean };
export type Report = { step: Parameters<NonNullable<Listener["step"]>> } | { paid: Cost } | { ready: string } | { done: { notes: string[]; credit: string; seconds: number } } | { failed: ReturnType<typeof explain> };

/** The settings a job may see: never the keys of the database and the bucket, and for corrections no AI key either, so a paid call is impossible. */
export const settingsFor = (job: Order["job"], env: NodeJS.ProcessEnv) =>
  Object.fromEntries(Object.entries(env).filter(([k]) => !/SUPABASE|^R2_/.test(k) && !(job === "rerender" && AI_KEYS.includes(k))));

/** Each job gets its own folder for temporary files, with this name and a random ending. */
export const TMP = "reel-job-";
/**
 * Ends a job with everything it has started. FFmpeg is in the group of the job. Remotion gives its Chrome a group of its own,
 * but its files are in the temporary folder of the job, and that name is in its command line.
 */
export function endJob(pid: number, tmp: string) {
  if (path.basename(tmp).startsWith(TMP)) spawnSync("pkill", ["-KILL", "-f", tmp]);
  try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ }
}

/** The pictures as they were uploaded are in assets/originals. The ready ones are made once. */
async function readyPictures(assets: string) {
  const from = path.join(assets, "originals");
  for (const f of (existsSync(from) ? await readdir(from) : []).sort()) {
    const n = /^photo-(\d+)\./.exec(f)?.[1], folder = path.join(assets, n ? "products" : "logo"), name = n ?? "logo";
    await mkdir(folder, { recursive: true });
    if (!(await readdir(folder)).some((x) => path.parse(x).name === name)) await readyPicture(path.join(from, f), path.join(folder, name), n ? `Product photo ${n}` : "Your logo");
  }
}

export async function runJob(o: Order, listener: Listener): Promise<{ notes: string[]; credit: string; seconds: number }> {
  const assets = path.join(o.dir, "assets"), reel = path.join(o.dir, "reel.mp4");
  await readyPictures(assets);
  let made: { notes: string[] };
  if (o.job === "rerender") made = await finishReel(o.dir, { template: o.template, fit: true, listener });
  else {
    const raw = path.join(o.dir, (await readdir(o.dir)).find((f) => /^raw\.\w+$/.test(f)) ?? "raw.mp4");
    const p = await probe(raw).catch(() => { throw new Plain("This video could not be opened. Please make a new reel and upload the original file from the phone."); });
    if (p.duration > LIMITS.videoSeconds + 1) throw new Plain(`This video is ${Math.floor(p.duration / 60)}:${String(Math.floor(p.duration % 60)).padStart(2, "0")} minutes long. The limit is ${LIMITS.videoSeconds / 60} minutes. Please make it shorter and upload it again.`);
    [made] = await Promise.all([
      makeReel(raw, o.dir, assets, { template: o.template, music: o.music, musicDir: path.join(root, "worker/assets/music"), fit: true, listener }),
      beforeVideo(raw, path.join(o.dir, "before.mp4")).then(() => listener.ready?.("before.mp4"))]);
  }
  listener.ready?.("reel.mp4");
  await Promise.all([thumbnail(reel, path.join(o.dir, "thumb.jpg")), lightVersion(reel, path.join(o.dir, "watch.mp4"))]);
  const { music }: Edit = JSON.parse(await readFile(path.join(o.dir, "edit.json"), "utf8")), track = path.join(root, music.file);
  return { notes: made.notes, credit: music.on && music.file && existsSync(track) ? await creditFor(track) : "", seconds: (await probe(reel)).duration };
}

if (import.meta.main && process.send) {
  // When the worker is gone, nothing of this job may go on.
  process.on("disconnect", () => endJob(process.pid, os.tmpdir()));
  const tell = (r: Report) => new Promise<void>((done) => process.send!(r, () => done()));
  process.once("message", async (o: Order) => {
    try { await tell({ done: await runJob(o, { step: (...step) => void tell({ step }), paid: (paid) => void tell({ paid }), ...(o.early && { ready: (ready) => void tell({ ready }) }) }) }); }
    catch (e) { console.error(e); await tell({ failed: explain(e) }); }
    process.exit(0);
  });
}
