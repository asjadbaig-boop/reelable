import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { findFaces } from "./face.ts";
import { FPS } from "./ffmpeg.ts";
import { prepare } from "./prepare.ts";
import { planCuts, type Range } from "./ranges.ts";
import { isLandscape, render } from "./render.ts";
import { CAREFUL_PADDING, findSpeech, type SpeechOptions } from "./speech.ts";

export type Settings = SpeechOptions & {
  minSilence: number; padding: number;
  /** Extra zoom on every second part, so joins look intended. 1 = off. */
  punch: number;
  /** Target loudness (LUFS). */
  loudness: number;
};

export const PRESETS: Record<string, Settings> = {
  gentle: { minSilence: 0.8, padding: 0.25, speechThreshold: 0.35, noiseMargin: 5, noiseLevel: null, keepUnsure: true, punch: 1.06, loudness: -16 },
  normal: { minSilence: 0.5, padding: 0.12, speechThreshold: 0.5, noiseMargin: 6, noiseLevel: null, keepUnsure: true, punch: 1.06, loudness: -16 },
  tight: { minSilence: 0.3, padding: 0.06, speechThreshold: 0.5, noiseMargin: 8, noiseLevel: null, keepUnsure: false, punch: 1.06, loudness: -16 },
};

export async function cutVideo(
  input: string, outBase: string, settings: Settings, extraRemove: Range[] = [],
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
    const plan = planCuts(voice.speech, p.frames, FPS, { ...settings, padding }, extraRemove);
    if (plan.keep.length === 0) throw new Error("Nothing would be left after cutting.");
    await mkdir(path.dirname(outBase), { recursive: true });
    const output = `${outBase}.mp4`;
    const { gainDb } = await render({ ...p, keep: plan.keep, faces, punch: settings.punch,
      loudness: settings.loudness, tmp, output });

    const sec = (r: Range) => ({ start: round(r.start / FPS), end: round(r.end / FPS), length: round((r.end - r.start) / FPS) });
    const report = {
      input: path.basename(input), output: path.basename(output),
      source: p.source,
      durationBefore: round(p.frames / FPS),
      durationAfter: round(plan.keep.reduce((n, k) => n + k.end - k.start, 0) / FPS),
      kept: plan.keep.map(sec), removed: plan.remove.map(sec),
      sound: { backgroundDb: round(voice.noiseDb), backgroundMeasured: voice.noiseMeasured,
        noisyClip: voice.careful, paddingUsed: padding, speechDb: round(voice.speechDb), volumeChangeDb: round(gainDb) },
      picture: { layout: upright ? "upright" : "landscape over blur", facePoints: faces.length },
      settings, processingSeconds: 0,
    };
    report.processingSeconds = round((performance.now() - started) / 1000);
    await writeFile(`${outBase}.json`, JSON.stringify(report, null, 2) + "\n");
    return { report, output, voice };
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000;
