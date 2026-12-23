import { writeFile } from "node:fs/promises";
import path from "node:path";
import { ffmpeg, FPS, RATE, SAMPLES_PER_FRAME } from "./ffmpeg.ts";
import { smoothPath, type FacePoint } from "./face.ts";
import type { Range } from "./ranges.ts";

const W = 1080, H = 1920;
/** Small zoom on upright video, so there is room to move the picture towards the face. */
const ROOM = 1.08;
/** Sideways video (or nearly square) is shown whole over a blurred copy. */
export const isLandscape = (w: number, h: number) => w / h > 0.8;

/**
 * Join the kept sound. At each join the two sides are blended over 20 ms, using a little of the
 * removed quiet part, so there is no click and the total length does not change.
 */
export function joinAudio(audio: Float32Array, keep: Range[]): Float32Array {
  const half = RATE * 0.01;
  const total = keep.reduce((n, k) => n + (k.end - k.start), 0) * SAMPLES_PER_FRAME;
  const out = new Float32Array(total * 2);
  const samples = audio.length / 2;
  let at = 0;
  keep.forEach((k, i) => {
    const from = k.start * SAMPLES_PER_FRAME, len = (k.end - k.start) * SAMPLES_PER_FRAME;
    const lead = i > 0 ? half : 0, tail = i < keep.length - 1 ? half : 0;
    for (let s = -lead; s < len + tail; s++) {
      let g = 1;
      if (lead && s < half) g = Math.sin(((s + half) / (2 * half)) * Math.PI / 2);
      if (tail && s >= len - half) g *= Math.cos(((s - len + half) / (2 * half)) * Math.PI / 2);
      // The very start and end of the reel fade from and to nothing.
      if (!lead && s < half) g *= s / half;
      if (!tail && s >= len - half) g *= (len - s) / half;
      const src = from + s, dst = at + s;
      if (src < 0 || src >= samples || dst < 0 || dst >= total) continue;
      out[dst * 2] += audio[src * 2] * g;
      out[dst * 2 + 1] += audio[src * 2 + 1] * g;
    }
    at += len;
  });
  return out;
}

/** An FFmpeg formula that follows straight lines between points. */
export function pathFormula(points: { t: number; v: number }[]): string {
  if (points.length === 0) return "0";
  const n = (v: number) => v.toFixed(3);
  const first = points[0], last = points[points.length - 1];
  const parts = [`lt(t,${n(first.t)})*${n(first.v)}`, `gte(t,${n(last.t)})*${n(last.v)}`];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    parts.push(`gte(t,${n(a.t)})*lt(t,${n(b.t)})*(${n(a.v)}+(t-${n(a.t)})*${n((b.v - a.v) / (b.t - a.t))})`);
  }
  return parts.join("+");
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Picture instructions for one kept part. */
function segmentFilter(k: Range, w: number, h: number, faces: FacePoint[], zoom: number): string {
  const trim = `trim=start_frame=${k.start}:end_frame=${k.end},setpts=PTS-STARTPTS`;
  const from = k.start / FPS, to = k.end / FPS;
  const near = smoothPath(faces.filter((f) => f.t >= from - 1 && f.t <= to + 1));
  const cover = Math.max(W / w, H / h) * (near.length ? zoom : 1);
  const sw = Math.ceil((w * cover) / 2) * 2, sh = Math.ceil((h * cover) / 2) * 2;
  let x = `${(sw - W) / 2}`, y = `${(sh - H) / 2}`;
  if (near.length) {
    x = pathFormula(near.map((f) => ({ t: f.t - from, v: clamp(f.x * sw - W / 2, 0, sw - W) })));
    // Eyes and mouth look best a little above the middle.
    y = pathFormula(near.map((f) => ({ t: f.t - from, v: clamp(f.y * sh - H * 0.42, 0, sh - H) })));
  }
  return `${trim},scale=${sw}:${sh}:flags=lanczos,crop=${W}:${H}:'${x}':'${y}',setsar=1`;
}

export async function render(o: {
  video: string; width: number; height: number; audio: Float32Array; keep: Range[];
  faces: FacePoint[]; punch: number; loudness: number; tmp: string; output: string; signal?: AbortSignal;
}): Promise<{ gainDb: number }> {
  // Sound: join, measure, then one steady volume change plus a limiter for the peaks.
  const pcm = path.join(o.tmp, "joined.f32");
  const joined = joinAudio(o.audio, o.keep);
  await writeFile(pcm, Buffer.from(joined.buffer));
  const raw = ["-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", pcm];
  const { stderr } = await ffmpeg([...raw, "-af", "loudnorm=print_format=json", "-f", "null", "-"], undefined, o.signal);
  const measured = Number(/"input_i"\s*:\s*"([^"]+)"/.exec(stderr)?.[1]);
  const gainDb = Number.isFinite(measured) && measured > -65 ? clamp(o.loudness - measured, -30, 30) : 0;

  // Picture.
  const n = o.keep.length;
  const graph: string[] = [];
  const land = isLandscape(o.width, o.height);
  const names = o.keep.map((_, i) => `[s${i}]`);
  graph.push(n > 1 ? `[0:v]split=${n}${names.join("")}` : `[0:v]null[s0]`);
  o.keep.forEach((k, i) => {
    const f = land ? `trim=start_frame=${k.start}:end_frame=${k.end},setpts=PTS-STARTPTS`
      : segmentFilter(k, o.width, o.height, o.faces, ROOM * (i % 2 ? o.punch : 1));
    graph.push(`[s${i}]${f}[v${i}]`);
  });
  const parts = o.keep.map((_, i) => `[v${i}]`).join("");
  graph.push(n > 1 ? `${parts}concat=n=${n}:v=1:a=0[joined]` : `[v0]null[joined]`);
  graph.push(land
    ? `[joined]split[a][b];[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,gblur=sigma=12,` +
      `eq=brightness=-0.08,scale=${W}:${H}[bg];[b]scale=${W}:${H}:force_original_aspect_ratio=decrease:` +
      `force_divisible_by=2:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=${FPS},format=yuv420p[v]`
    : `[joined]fps=${FPS},format=yuv420p[v]`);
  graph.push(`[1:a]volume=${gainDb.toFixed(2)}dB,alimiter=limit=0.8:attack=5:release=60:level=0:latency=1[a1]`);
  const script = path.join(o.tmp, "graph.txt");
  await writeFile(script, graph.join(";\n"));
  await ffmpeg(["-i", o.video, ...raw, "-/filter_complex", script, "-map", "[v]", "-map", "[a1]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "14", "-profile:v", "high", "-colorspace", "bt709",
    "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-c:a", "aac", "-b:a", "192k", "-ar", String(RATE), "-movflags", "+faststart", o.output], undefined, o.signal);
  return { gainDb };
}
