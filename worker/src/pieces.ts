// The finished video is kept in pieces of 2 seconds. After a correction only the pieces that look different are drawn again.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { ffmpeg } from "./ffmpeg.ts";

/** Pictures in one piece. Each piece starts with a complete picture, so pieces can be swapped without encoding the others again. */
export const PIECE = 60;
/** For the encoder: a complete picture exactly at the start of every piece, and nowhere else. */
export const KEYFRAMES = ["-g", String(PIECE), "-keyint_min", String(PIECE), "-sc_threshold", "0"];
export const pieceCount = (frames: number) => Math.ceil(frames / PIECE);

/** Neighbours are drawn in one go. A single good piece in between is drawn too, because starting again takes longer. */
export function runs(missing: number[]): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (const i of missing) { const l = out.at(-1); if (l && i - l.to <= 2) l.to = i; else out.push({ from: i, to: i }); }
  return out;
}

/**
 * `names[i]` says what is to be seen in piece i. A piece with that name is used again, everything else is drawn.
 * `draw` makes the pictures from the first to the last frame, both included. Returns how many pictures were drawn.
 */
export async function joinPieces(o: { dir: string; names: string[]; frames: number; output: string; progress?: (part: number) => void;
  draw: (first: number, last: number, output: string, done: (pictures: number) => void) => Promise<unknown> }): Promise<number> {
  await mkdir(o.dir, { recursive: true });
  const file = (i: number) => path.join(o.dir, `${o.names[i]}.mp4`), tmp = await mkdtemp(path.join(o.dir, "tmp-"));
  const todo = runs(o.names.flatMap((_, i) => existsSync(file(i)) ? [] : [i])).map((r) => ({ ...r, first: r.from * PIECE, last: Math.min(o.frames, (r.to + 1) * PIECE) - 1 }));
  const all = todo.reduce((n, r) => n + r.last - r.first + 1, 0);
  let drawn = 0;
  try {
    for (const [k, r] of todo.entries()) {
      const whole = path.join(tmp, `run${k}.mp4`), cuts = [];
      await o.draw(r.first, r.last, whole, (n) => o.progress?.((drawn + n) / all));
      for (let i = r.from + 1; i <= r.to; i++) cuts.push((i - r.from) * PIECE);
      if (cuts.length) await ffmpeg(["-i", whole, "-map", "0:v", "-c", "copy", "-f", "segment", "-segment_frames", cuts.join(","), "-reset_timestamps", "1", path.join(tmp, `run${k}-%d.mp4`)]);
      else await rename(whole, path.join(tmp, `run${k}-0.mp4`));
      for (let i = r.from; i <= r.to; i++) await rename(path.join(tmp, `run${k}-${i - r.from}.mp4`), file(i));
      drawn += r.last - r.first + 1;
    }
    const list = path.join(tmp, "pieces.txt");
    await writeFile(list, o.names.map((_, i) => `file '${file(i).replaceAll("'", "'\\''")}'\n`).join(""));
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", list, "-map", "0:v", "-c", "copy", o.output]);
  } finally { await rm(tmp, { recursive: true, force: true }); }
  for (const f of await readdir(o.dir)) if (!o.names.includes(path.parse(f).name)) await rm(path.join(o.dir, f), { recursive: true, force: true });
  return drawn;
}
