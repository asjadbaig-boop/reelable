import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { reduceNoise } from "./denoise.ts";
import { findFaces } from "./face.ts";
import { FPS } from "./ffmpeg.ts";
import { prepare } from "./prepare.ts";
import { planCuts, type Range } from "./ranges.ts";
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

export async function cutVideo(
  input: string, outBase: string, settings: Settings, extraRemove: Range[] = [],
  /** Gets the original sound, the places with speech and the upright video, returns the words that were heard. */
  listen?: (audio: Float32Array, chunks: Range[], speech: Range[], video: string) => Promise<Transcript & { extraRemove?: Range[] }>,
) {
  const started = performance.now();
  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-cut-"));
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
    const transcript = listen && heard.length ? await listen(p.audio, chunkSpeech(heard, seconds), voice.speech, p.video) : null;
    const decided = transcript ? speechWithWords(voice.speech, voice.unsure, transcript.words, seconds)
      : { speech: voice.speech, extraRemove: [] };
    const plan = planCuts(decided.speech, p.frames, FPS, { ...settings, padding }, [...extraRemove, ...decided.extraRemove, ...(transcript?.extraRemove ?? [])]);
    if (plan.keep.length === 0) throw new Error("Nothing would be left after cutting.");
    await mkdir(path.dirname(outBase), { recursive: true });
    const output = `${outBase}.mp4`;
    // When the room is nearly as loud as the voice, strong filtering would eat into the voice.
    const denoise = voice.careful ? settings.denoise / 2 : settings.denoise;
    const clean = await reduceNoise(p.audio, heard, denoise, tmp);
    const { gainDb } = await render({ ...p, audio: clean.audio, keep: plan.keep, faces, punch: settings.punch,
      loudness: settings.loudness, tmp, output });

    const sec = (r: Range) => ({ start: round(r.start / FPS), end: round(r.end / FPS), length: round((r.end - r.start) / FPS) });
    const report = {
      input: path.basename(input), output: path.basename(output),
      source: p.source,
      durationBefore: round(p.frames / FPS),
      durationAfter: round(plan.keep.reduce((n, k) => n + k.end - k.start, 0) / FPS),
      kept: plan.keep.map(sec), removed: plan.remove.map(sec),
      sound: { backgroundDb: round(voice.noiseDb), backgroundMeasured: voice.noiseMeasured,
        noisyClip: voice.careful, noiseReductionDb: clean.sample ? denoise : 0, paddingUsed: padding, speechDb: round(voice.speechDb), volumeChangeDb: round(gainDb) },
      picture: { layout: upright ? "upright" : "landscape over blur", facePoints: faces.length },
      settings, processingSeconds: 0,
    };
    report.processingSeconds = round((performance.now() - started) / 1000);
    await writeFile(`${outBase}.json`, JSON.stringify(report, null, 2) + "\n");
    const keepSeconds = plan.keep.map((k) => ({ start: k.start / FPS, end: k.end / FPS }));
    return { report, output, voice, transcript, frames: plan.keep.reduce((n, k) => n + k.end - k.start, 0),
      words: transcript ? wordsAfterCut(transcript.words, keepSeconds) : [] };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;
