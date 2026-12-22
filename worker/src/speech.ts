import path from "node:path";
import ort from "onnxruntime-node";
import { RATE } from "./ffmpeg.ts";
import { mergeRanges, type Range } from "./ranges.ts";

const VAD_RATE = 16000;
const WINDOW = 512; // 32 ms, the size the Silero model expects
/** Voice less than this far above the room counts as a noisy clip. */
const CAREFUL_BELOW_DB = 8;
/** A word makes the detector at least this sure at some moment (at the normal threshold). */
const SURE_PEAK = 0.65;
/** Extra quiet time kept around speech in a noisy clip (seconds). */
export const CAREFUL_PADDING = 0.1;
const STEP = WINDOW / VAD_RATE;
const MODEL = path.join(import.meta.dirname, "../assets/models/silero_vad.onnx");

export type SpeechOptions = {
  /** 0..1. How sure the voice detector must be before we call it speech. */
  speechThreshold: number;
  /** Sound this many dB above the background is protected next to speech. */
  noiseMargin: number;
  /** Background level in dBFS. Null means measure it from the clip. */
  noiseLevel: number | null;
  /** Keep sounds that might be speech. */
  keepUnsure: boolean;
};

export type SpeechResult = {
  /** True when the room is nearly as loud as the voice, so we cut more carefully. */
  careful: boolean;
  /** Sounds that might be a voice ("hmm"). Not part of `speech` unless keepUnsure is on. */
  unsure: Range[];
  speech: Range[]; noiseDb: number; speechDb: number; noiseMeasured: boolean;
  /** Per 32 ms window, for checking and debugging. */
  probs: number[]; levels: number[]; pitch: number[];
};

/** Average to mono and drop to 16 kHz with a simple low-pass (good enough for detection). */
export function toMono16k(stereo: Float32Array): Float32Array {
  const ratio = RATE / VAD_RATE;
  const n = Math.floor(stereo.length / 2 / ratio);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < ratio; j++) { const k = (i * ratio + j) * 2; s += stereo[k] + stereo[k + 1]; }
    out[i] = s / (2 * ratio);
  }
  return out;
}

const percentile = (v: number[], p: number) =>
  v.length ? [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] : -100;

function levelsDb(a: Float32Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < a.length; i += WINDOW) {
    const end = Math.min(a.length, i + WINDOW);
    let s = 0;
    for (let j = i; j < end; j++) s += a[j] * a[j];
    out.push(10 * Math.log10(s / (end - i) + 1e-10));
  }
  return out;
}

/**
 * 0..1 per window: how strongly the sound repeats at the pitch of a human voice (80-350 Hz).
 * A soft "hmm" scores high. A thump, a fan or a rustle scores low.
 */
function pitchStrength(a: Float32Array): number[] {
  const out: number[] = [];
  const N = 768;
  for (let i = 0; i < a.length; i += WINDOW) {
    const s = Math.max(0, i - 128);
    let best = 0;
    for (let lag = 46; lag <= 200; lag++) {
      let same = 0, e1 = 0, e2 = 0;
      for (let k = s; k < s + N && k + lag < a.length; k++) {
        same += a[k] * a[k + lag]; e1 += a[k] * a[k]; e2 += a[k + lag] * a[k + lag];
      }
      best = Math.max(best, same / Math.sqrt(e1 * e2 + 1e-12));
    }
    out.push(best);
  }
  return out;
}

async function voiceProbabilities(a: Float32Array, gain: number): Promise<number[]> {
  const session = await ort.InferenceSession.create(MODEL, { logSeverityLevel: 3 });
  const sr = new ort.Tensor("int64", BigInt64Array.from([BigInt(VAD_RATE)]), []);
  let state: ort.Tensor = new ort.Tensor("float32", new Float32Array(256), [2, 1, 128]);
  let context = new Float32Array(64);
  const out: number[] = [];
  for (let i = 0; i < a.length; i += WINDOW) {
    const x = new Float32Array(64 + WINDOW);
    x.set(context);
    for (let j = 0; j < WINDOW && i + j < a.length; j++)
      x[64 + j] = Math.max(-1, Math.min(1, a[i + j] * gain));
    context = x.slice(WINDOW);
    const r = await session.run({ input: new ort.Tensor("float32", x, [1, x.length]), state, sr });
    state = r.stateN;
    out.push((r.output.data as Float32Array)[0]);
  }
  return out;
}

/** Turn per-window numbers into speech ranges. Separate from the model so it can be tested. */
export function rangesFromWindows(
  probs: number[], levels: number[], pitch: number[], noiseDb: number, o: SpeechOptions, duration: number,
): { speech: Range[]; unsure: Range[] } {
  const n = probs.length;
  const loud = (i: number) => levels[i] > noiseDb + o.noiseMargin;
  const low = o.speechThreshold * 0.5;
  const isSpeech = new Array<boolean>(n).fill(false);
  // Starts when the detector is sure, continues while it is still half sure.
  let on = false;
  for (let i = 0; i < n; i++) { on = probs[i] >= (on ? low : o.speechThreshold); isSpeech[i] = on; }
  for (let i = n - 1, back = false; i >= 0; i--) {
    back = probs[i] >= (back ? low : o.speechThreshold);
    isSpeech[i] ||= back;
  }
  // A doubtful stretch that is never louder than the room (a breath, for example) is not a word.
  const isUnsure = new Array<boolean>(n).fill(false);
  for (let i = 0; i < n; i++) {
    if (!isSpeech[i]) continue;
    let end = i, sure = 0, heard = false;
    for (; end < n && isSpeech[end]; end++) { sure = Math.max(sure, probs[end]); heard ||= loud(end); }
    if (!heard && sure < 0.8) isSpeech.fill(false, i, end);
    // Heard, but the detector never became sure: a "hmm", or a mumbled word.
    else if (sure < SURE_PEAK * o.speechThreshold / 0.5) { isSpeech.fill(false, i, end); isUnsure.fill(true, i, end); }
    i = end;
  }
  // Louder than the room, with a voice-like pitch, for two windows or more: unsure too.
  const maybe = (i: number) => i >= 0 && i < n && probs[i] >= 0.12 && loud(i) && pitch[i] >= 0.65;
  for (let i = 0; i < n; i++)
    if (!isSpeech[i] && maybe(i) && (maybe(i - 1) || maybe(i + 1))) isUnsure[i] = true;
  if (o.keepUnsure) isUnsure.forEach((u, i) => { if (u) isSpeech[i] = true; });

  // Soft word endings and beginnings: grow while the sound is still above the background.
  const MAX_GROW = Math.round(0.35 / STEP);
  const grown = [...isSpeech];
  for (let i = 0; i < n; i++) {
    if (!isSpeech[i]) continue;
    for (const dir of [1, -1]) {
      if (isSpeech[i + dir] !== false) continue;
      for (let k = 1, quiet = 0; k <= MAX_GROW && i + dir * k >= 0 && i + dir * k < n; k++) {
        quiet = loud(i + dir * k) ? 0 : quiet + 1;
        if (quiet > 1) break;
        if (quiet === 0) for (let m = 1; m <= k; m++) grown[i + dir * m] = true;
      }
    }
  }
  const toRanges = (on: boolean[]) => mergeRanges(
    on.flatMap((s, i) => (s ? [{ start: i * STEP, end: (i + 1) * STEP }] : [])), duration);
  return { speech: toRanges(grown), unsure: toRanges(isUnsure) };
}

export async function findSpeech(stereo: Float32Array, o: SpeechOptions): Promise<SpeechResult> {
  const mono = toMono16k(stereo);
  const duration = stereo.length / 2 / RATE;
  const levels = levelsDb(mono);
  // Bring quiet recordings to a normal level for the detector only.
  const gain = Math.min(30, 10 ** ((-20 - percentile(levels, 0.95)) / 20));
  const probs = await voiceProbabilities(mono, gain);
  const pitch = pitchStrength(mono);
  // Background = typical level where the detector hears no voice. Digital silence is ignored.
  let quiet = levels.filter((l, i) => probs[i] < 0.1 && l > -90);
  if (quiet.length < 10) quiet = [percentile(levels.filter((l) => l > -90), 0.1)];
  const noiseDb = o.noiseLevel ?? percentile(quiet, 0.5);
  const speechDb = percentile(levels.filter((_, i) => probs[i] >= 0.5), 0.5);
  // In a loud room soft sounds are half hidden, so accept speech the detector is less sure about.
  const careful = speechDb - noiseDb < CAREFUL_BELOW_DB;
  const used = careful ? { ...o, speechThreshold: o.speechThreshold * 0.5 } : o;
  return {
    careful, ...rangesFromWindows(probs, levels, pitch, noiseDb, used, duration),
    noiseDb, speechDb, noiseMeasured: o.noiseLevel === null, probs, levels, pitch,
  };
}
