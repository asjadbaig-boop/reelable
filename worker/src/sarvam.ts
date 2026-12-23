import { RATE } from "./ffmpeg.ts";
import { Plain } from "./plain.ts";
import type { Range } from "./ranges.ts";
import { sarvamCostInr } from "../../shared/prices.ts";
import { fillMissingTimes, type RawWord, type Word } from "./transcript.ts";

/** The words that were heard, in the letters of the language that was spoken. captions.ts makes the English captions from them. */
export type Transcript = { words: Word[]; text: string; language: string | null; model: string; costInr: number };
/** verbatim: word for word, also every "hmm", so its sound can be cut out. unknown: Sarvam finds out the language by itself. */
export const ASK = { mode: "verbatim", language_code: "unknown", timestamp_granularity: "word" };
/** The second hearing: Sarvam's own English translation. It has no times for the words. */
export const ASK_ENGLISH = { mode: "translate", language_code: "unknown" };
export const speechModel = () => process.env.SARVAM_MODEL || "saaras:v4";

const VAD_RATE = 16000;

/** One part of the clip as a 16 kHz mono WAV, raised to a normal level when quiet. */
export function wavPart(stereo: Float32Array, part: Range): Buffer {
  const step = RATE / VAD_RATE, from = Math.floor(part.start * VAD_RATE);
  const n = Math.min(Math.floor(stereo.length / 2 / step) - from, Math.floor((part.end - part.start) * VAD_RATE));
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < step; j++) { const k = ((from + i) * step + j) * 2; x[i] += (stereo[k] + stereo[k + 1]) / (2 * step); }
  }
  const loud = Float32Array.from(x, Math.abs).sort()[Math.floor(n * 0.99)] || 1;
  const gain = Math.min(30, Math.max(1, 0.4 / loud));
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(VAD_RATE, 24); b.writeUInt32LE(VAD_RATE * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i] * gain)) * 32767), 44 + i * 2);
  return b;
}

const EXPLAIN: Record<number, string> = {
  402: "Your Sarvam credit is used up. Add credit in the Sarvam dashboard.",
  403: "Sarvam did not accept the key. Check SARVAM_API_KEY in .env.local.",
};

async function callOnce(wav: Buffer, ask: Record<string, string>) {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Plain("No Sarvam key found. Put SARVAM_API_KEY in .env.local.");
  const base = process.env.SARVAM_BASE_URL || "https://api.sarvam.ai";
  for (let attempt = 1; ; attempt++) {
    const form = new FormData();
    form.set("file", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "audio.wav");
    for (const [k, v] of Object.entries({ model: speechModel(), ...ask })) form.set(k, v);
    let status = 0, detail = "";
    try {
      const r = await fetch(`${base}/speech-to-text`, { method: "POST", body: form,
        headers: { "api-subscription-key": key }, signal: AbortSignal.timeout(60_000) });
      if (r.ok) return await r.json() as { transcript: string; language_code: string | null; words?: RawWord[] };
      status = r.status;
      detail = (await r.text()).slice(0, 300);
    } catch (e) { detail = e instanceof Error ? e.message : String(e); }
    // Only try again when waiting can help: no connection, too many requests, server trouble.
    const temporary = status === 0 || status === 429 || status >= 500;
    if (!temporary || attempt === 3) throw new Plain(EXPLAIN[status] ?? `Sarvam, the speech service, ${temporary ? "does not answer right now. Try again in a few minutes" : "refused this recording"}.\nSarvam failed (${status || "no connection"}): ${detail}`, { again: temporary });
    await new Promise((r) => setTimeout(r, Number(process.env.SARVAM_RETRY_MS ?? 2000) * attempt));
  }
}

/** Every piece of the sound, three at the same time, so a long video does not take three times as long. */
async function eachPart<T>(chunks: Range[], work: (c: Range) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < chunks.length; i += 3) out.push(...await Promise.all(chunks.slice(i, i + 3).map(work)));
  return out;
}

export async function transcribe(audio: Float32Array, chunks: Range[]): Promise<Transcript> {
  const words: Word[] = [], texts: string[] = [], answers = await eachPart(chunks, (c) => callOnce(wavPart(audio, c), ASK));
  let language: string | null = null;
  for (const [i, c] of chunks.entries()) {
    const r = answers[i], timed = r.words ?? [];
    if (r.transcript.trim() && timed.length === 0) throw new Plain("Sarvam, the speech service, sent words without their times. Try again in a few minutes.");
    for (const w of fillMissingTimes(timed, c.end - c.start))
      if (w.text.trim()) words.push({ text: w.text.trim(), start: w.start + c.start, end: w.end + c.start });
    texts.push(r.transcript.trim());
    language ??= r.language_code;
  }
  return { words, text: texts.join(" "), language, model: speechModel(), costInr: sarvamCostInr(chunks.map((c) => c.end - c.start)) };
}

/** What was said, translated by Sarvam itself. Used to find words that were heard in another way, and as the captions when Claude has no room.
 *  `parts`: each piece of the sound with its start. Missing in answers saved before Phase 6. */
export async function translate(audio: Float32Array, chunks: Range[]): Promise<{ text: string; parts?: { start: number; text: string }[]; costInr: number }> {
  const parts = await eachPart(chunks, async (c) => ({ start: c.start, text: (await callOnce(wavPart(audio, c), ASK_ENGLISH)).transcript.trim() }));
  return { text: parts.map((p) => p.text).join(" ").trim(), parts, costInr: sarvamCostInr(chunks.map((c) => c.end - c.start)) };
}

/** Free stand-in for building and testing: something is "said" wherever someone speaks. */
export function mockTranscript(speech: Range[]): Transcript {
  const words = speech.flatMap((s) => {
    const n = Math.max(1, Math.round((s.end - s.start) / 0.4)), len = (s.end - s.start) / n;
    return Array.from({ length: n }, (_, i): Word => ({ text: "sample", start: s.start + i * len, end: s.start + (i + 1) * len }));
  });
  return { words, text: "sample", language: null, model: "mock", costInr: 0 };
}
