// Light colour correction. Product photos are never touched, only the video.
import { existsSync } from "node:fs";
import { constants, copyFile, readdir, readFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { Grade } from "../../shared/plan.ts";
import { hash } from "./cache.ts";
import type { FacePoint } from "./face.ts";
import { ffmpeg } from "./ffmpeg.ts";

const W = 90, H = 160;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Measure the video and propose small corrections. Skin decides the brightness, not the background. */
export async function measureGrade(video: string, faces: FacePoint[], signal?: AbortSignal): Promise<Grade> {
  const { stdout: b } = await ffmpeg(["-i", video, "-vf", `fps=1,scale=${W}:${H}:in_color_matrix=bt709,format=rgb24`, "-f", "rawvideo", "-"], undefined, signal);
  const frames = Math.floor(b.length / (W * H * 3));
  const skin: number[] = [], all: number[] = [];
  let r = 0, blue = 0, neutral = 0;
  for (let f = 0; f < frames; f++) {
    const face = faces.find((p) => Math.abs(p.t - f) < 0.4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (f * W * H + y * W + x) * 3, R = b[i] / 255, G = b[i + 1] / 255, B = b[i + 2] / 255;
      const l = 0.2126 * R + 0.7152 * G + 0.0722 * B, max = Math.max(R, G, B), sat = max ? (max - Math.min(R, G, B)) / max : 0;
      all.push(l);
      // Upper middle of the face: forehead and cheeks, not beard or hair.
      if (face?.h && Math.abs(x / W - face.x) < (face.w ?? 0) * 0.25 && y / H > face.y - face.h * 0.3 && y / H < face.y + face.h * 0.1) skin.push(l);
      if (sat < 0.12 && l > 0.35 && l < 0.93) { r += R; blue += B; neutral++; }
    }
  }
  const mid = (a: number[], q = 0.5) => a.sort((p, q2) => p - q2)[Math.floor((a.length - 1) * q)];
  const bright = skin.length > 50 ? mid(skin) : mid(all);
  const exposure = clamp(1 + (0.52 / Math.max(0.05, bright) - 1) * 0.6, 0.92, 1.2);
  const range = mid(all, 0.98) - mid(all, 0.02);
  // Only a small part of what a grey surface suggests, because walls are often painted.
  const warmth = neutral > all.length * 0.02 ? clamp((blue / r - 1) * 0.35, -0.04, 0.04) : 0;
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return { on: true, exposure: round(exposure), contrast: range < 0.8 ? 1.08 : 1.04, warmth: round(warmth), saturation: 1.03 };
}

/** The FFmpeg instructions for a grade. White stays white and black stays black. */
export function gradeFilter(g: Grade): string {
  const curve = Array.from({ length: 9 }, (_, i) => {
    const x = i / 8, lifted = x ** (1 / (1 + (g.exposure - 1) * 1.6));
    // The turning point is at a dark skin tone, so more contrast never makes a face darker.
    const s = lifted + (g.contrast - 1) * Math.sin((lifted ** 0.576 - 0.5) * 2 * Math.PI) / Math.PI;
    return `${x.toFixed(3)}/${clamp(s, 0, 1).toFixed(4)}`;
  }).join(" ");
  return `scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=gbrp,` +
    `colorchannelmixer=rr=${(1 + g.warmth).toFixed(4)}:bb=${(1 - g.warmth).toFixed(4)},curves=all='${curve}',` +
    `scale=out_color_matrix=bt709:in_range=pc:out_range=tv,format=yuv420p,eq=saturation=${g.saturation}`;
}

/** Keeps the corrected video next to the cut video as graded-<code>.mp4, and uses it again until the cut video or the colours change.
 *  A copy of it goes to `output`. `again` is true when the kept one was used. */
export async function gradedVideo(cut: string, g: Grade, output?: string, signal?: AbortSignal): Promise<{ name: string; again: boolean }> {
  const how = [...(g.on ? ["-vf", gradeFilter(g)] : []), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "13",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
  const dir = path.dirname(cut), name = `graded-${hash(await readFile(cut), ...how)}.mp4`, kept = path.join(dir, name), again = existsSync(kept);
  if (!again) {
    // Finished under another name first, so a stopped run never leaves half a video behind.
    const part = path.join(dir, `part-${name}`);
    try { await ffmpeg(["-i", cut, ...how, part], undefined, signal); await rename(part, kept); } finally { await rm(part, { force: true }); }
    for (const f of await readdir(dir)) if (/^graded-[0-9a-f]{24}\.mp4$/.test(f) && f !== name) await rm(path.join(dir, f));
  }
  if (output) await copyFile(kept, output, constants.COPYFILE_FICLONE);
  return { name, again };
}

/** Top row before, bottom row after, at the given seconds. */
export async function beforeAfter(before: string, after: string, times: number[], output: string) {
  const pick = times.map((t) => `eq(n\\,${Math.round(t * 30)})`).join("+");
  const row = (i: number) => `[${i}:v]select='${pick}',scale=360:640,tile=${times.length}x1:padding=8:color=white[r${i}]`;
  await ffmpeg(["-i", before, "-i", after, "-filter_complex", `${row(0)};${row(1)};[r0][r1]vstack=inputs=2`, "-frames:v", "1", "-update", "1", "-q:v", "2", output]);
}
