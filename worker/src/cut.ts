import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { reduceNoise } from "./denoise.ts";
import { findFaces } from "./face.ts";
import { FPS } from "./ffmpeg.ts";
import { prepare } from "./prepare.ts";
import { planCuts, type FramePlan, type Range } from "./ranges.ts";
import { isLandscape, render } from "./render.ts";
import { CAREFUL_PADDING, findSpeech, type SpeechOptions } from "./speech.ts";
import type { Transcript } from "./sarvam.ts";
import { chunkSpeech, speechWithWords, wordsAfterCut } from "./transcript.ts";

export type Settings = SpeechOptions & {
  minSilence: number; padding: number;
  /** Extra zoom on every second part, so joins look intended. 1 = off. */
  punch: number;
  /** Noise reduction in dB. 0 = off. */
  denoise: number;
  /** Target loudness (LUFS). */
  loudness: number;
};

export const PRESETS: Record<string, Settings> = {
  gentle: { minSilence: 0.8, padding: 0.25, speechThreshold: 0.35, noiseMargin: 5, noiseLevel: null, keepUnsure: true, punch: 1.06, denoise: 9, loudness: -16 },
  normal: { minSilence: 0.5, padding: 0.12, speechThreshold: 0.5, noiseMargin: 6, noiseLevel: null, keepUnsure: false, punch: 1.06, denoise: 9, loudness: -16 },
  tight: { minSilence: 0.3, padding: 0.06, speechThreshold: 0.5, noiseMargin: 8, noiseLevel: null, keepUnsure: false, punch: 1.06, denoise: 9, loudness: -16 },
};

type Listened = Transcript & { extraRemove?: Range[] };

export async function cutVideo<T = undefined>(
  input: string, outBase: string, settings: Settings, extraRemove: Range[] = [],
  /**
   * Gets the original sound, the places with speech and the upright video, returns the words that were heard. With `early` it can say
   * before that what is known so far: then the cut starts at once, and is thrown away only when something else goes in the end.
   */
  listen?: (audio: Float32Array, chunks: Range[], speech: Range[], video: string, early: (soFar: Listened) => void) => Promise<Listened>,
  /** Work on the cut video. It starts as soon as that is there, also after an early start. */
  next?: (video: string, signal: AbortSignal) => Promise<T>,
) {
  const started = performance.now();
  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-cut-"));
  // Under another name until it is certain, so an older reel in this folder never gets a wrong cut.
  const output = `${outBase}.mp4`, part = `${outBase}-part.mp4`;
  let begun: { keep: string; stop: AbortController; work: Promise<{ gainDb: number; sample: Range | null; next?: T }> } | null = null;
  const drop = async () => { begun?.stop.abort(); await begun?.work.catch(() => {}); begun = null; };
  try {
    const p = await prepare(input, tmp);
    const upright = !isLandscape(p.width, p.height);
    const [voice, faces] = await Promise.all([
      findSpeech(p.audio, settings),
      upright ? findFaces(p.video, p.width, p.height) : [],
    ]);
    const padding = settings.padding + (voice.careful ? CAREFUL_PADDING : 0);
    const seconds = p.frames / FPS;
    const heard = [...voice.speech, ...voice.unsure];
    // When the room is nearly as loud as the voice, strong filtering would eat into the voice.
    const denoise = voice.careful ? settings.denoise / 2 : settings.denoise;
    await mkdir(path.dirname(outBase), { recursive: true });
    const decide = (t: Listened | null): FramePlan => {
      const d = t ? speechWithWords(voice.speech, voice.unsure, t.words, seconds) : { speech: voice.speech, extraRemove: [] };
      return planCuts(d.speech, p.frames, FPS, { ...settings, padding }, [...extraRemove, ...d.extraRemove, ...(t?.extraRemove ?? [])]);
    };
    let quiet: ReturnType<typeof reduceNoise> | undefined;
    const start = ({ keep }: FramePlan) => {
      const stop = new AbortController(), work = (async () => {
        const clean = await (quiet ??= reduceNoise(p.audio, heard, denoise, tmp));
        const { gainDb } = await render({ ...p, audio: clean.audio, keep, faces, punch: settings.punch, loudness: settings.loudness, tmp, output: part, signal: stop.signal });
        return { gainDb, sample: clean.sample, next: await next?.(part, stop.signal) };
      })();
      // Waited for below. Until then a mistake must not end the program.
      work.catch(() => {});
      return { keep: JSON.stringify(keep), stop, work };
    };
    const transcript = listen && heard.length ? await listen(p.audio, chunkSpeech(heard, seconds), voice.speech, p.video, (t) => { begun ??= start(decide(t)); }) : null;
    const plan = decide(transcript);
    if (plan.keep.length === 0) throw new Error("Nothing would be left after cutting.");
    if (begun && (begun as { keep: string }).keep !== JSON.stringify(plan.keep)) await drop();
    begun ??= start(plan);
    const { gainDb, sample, next: after } = await begun.work;
    await rename(part, output);

    const sec = (r: Range) => ({ start: round(r.start / FPS), end: round(r.end / FPS), length: round((r.end - r.start) / FPS) });
    const report = {
      input: path.basename(input), output: path.basename(output),
      source: p.source,
      durationBefore: round(p.frames / FPS),
      durationAfter: round(plan.keep.reduce((n, k) => n + k.end - k.start, 0) / FPS),
      kept: plan.keep.map(sec), removed: plan.remove.map(sec),
      sound: { backgroundDb: round(voice.noiseDb), backgroundMeasured: voice.noiseMeasured,
        noisyClip: voice.careful, noiseReductionDb: sample ? denoise : 0, paddingUsed: padding, speechDb: round(voice.speechDb), volumeChangeDb: round(gainDb) },
      picture: { layout: upright ? "upright" : "landscape over blur", facePoints: faces.length },
      settings, processingSeconds: 0,
    };
    report.processingSeconds = round((performance.now() - started) / 1000);
    await writeFile(`${outBase}.json`, JSON.stringify(report, null, 2) + "\n");
    const keepSeconds = plan.keep.map((k) => ({ start: k.start / FPS, end: k.end / FPS }));
    return { report, output, voice, transcript, after, frames: plan.keep.reduce((n, k) => n + k.end - k.start, 0),
      words: transcript ? wordsAfterCut(transcript.words, keepSeconds) : [] };
  } finally {
    await drop();
    await rm(part, { force: true });
    await rm(tmp, { recursive: true, force: true });
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;
