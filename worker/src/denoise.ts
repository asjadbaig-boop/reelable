import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { ffmpeg, RATE } from "./ffmpeg.ts";
import { invertRanges, type Range } from "./ranges.ts";

/** The afftdn filter hands the sound back this many samples late (measured, and checked by a test). */
const FILTER_DELAY = 1200;
const SAMPLE_SECONDS = 1;
/** The filter only works well when the noise is quiet, so every clip's noise is brought to this level first. */
const WORK_LEVEL_DB = -62;

/** The quietest second (or less) of a part without speech: a clean example of the room's noise. */
export function quietSample(audio: Float32Array, speech: Range[]): Range | null {
  const duration = audio.length / 2 / RATE;
  let best: Range | null = null, bestLevel = Infinity;
  for (const g of invertRanges(speech, duration)) {
    // Stay away from the edges, where words begin and end.
    const from = g.start + 0.1, to = g.end - 0.1;
    if (to - from < 0.3) continue;
    const len = Math.min(SAMPLE_SECONDS, to - from);
    for (let t = from; t + len <= to + 1e-9; t += 0.1) {
      let sum = 0, n = 0, silent = 0;
      for (let i = Math.floor(t * RATE); i < Math.floor((t + len) * RATE); i += 7) {
        const v = audio[i * 2]; sum += v * v; n++; if (v === 0) silent++;
      }
      // Prefer longer samples slightly; skip digital silence, which teaches the filter nothing.
      const level = 10 * Math.log10(sum / n + 1e-12) - len * 3;
      if (silent < n / 2 && level < bestLevel) { bestLevel = level; best = { start: t, end: t + len }; }
    }
  }
  return best;
}

/**
 * Lower steady room noise by up to `strength` dB. The filter learns the noise from a quiet moment of
 * the same clip, placed in front of the sound and removed again afterwards. Length does not change.
 */
export async function reduceNoise(audio: Float32Array, speech: Range[], strength: number, tmp: string) {
  const sample = strength > 0 ? quietSample(audio, speech) : null;
  if (!sample) return { audio, sample: null };
  const lead = audio.subarray(Math.floor(sample.start * RATE) * 2, Math.floor(sample.end * RATE) * 2);
  const seconds = lead.length / 2 / RATE;
  const joined = new Float32Array(lead.length + audio.length + FILTER_DELAY * 2);
  joined.set(lead); joined.set(audio, lead.length);
  const noise = 10 * Math.log10(lead.reduce((n, v) => n + v * v, 0) / lead.length + 1e-12);
  const gain = 10 ** ((WORK_LEVEL_DB - noise) / 20);
  for (let i = 0; i < joined.length; i++) joined[i] *= gain;
  const from = path.join(tmp, "noisy.f32"), to = path.join(tmp, "clean.f32");
  await writeFile(from, Buffer.from(joined.buffer));
  const raw = ["-f", "f32le", "-ar", String(RATE), "-ac", "2"];
  await ffmpeg([...raw, "-i", from, "-af",
    `highpass=f=80,asendcmd=c='0.02 afftdn sn start;${(seconds - 0.02).toFixed(3)} afftdn sn stop',afftdn=nr=${strength}`,
    ...raw, to]);
  const b = await readFile(to);
  const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3)));
  const clean = new Float32Array(audio.length);
  clean.set(all.subarray(lead.length + FILTER_DELAY * 2, lead.length + FILTER_DELAY * 2 + audio.length));
  for (let i = 0; i < clean.length; i++) clean[i] /= gain;
  return { audio: clean, sample };
}
