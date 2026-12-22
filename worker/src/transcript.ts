// Words and their times. Pure functions, no network.
import { mapTime, mergeRanges, type Range } from "./ranges.ts";

export type Word = {
  text: string; start: number; end: number;
  /** The speaker paused before this word (the pause itself may be cut out). */
  afterPause?: boolean;
  /** An important word, shown stronger. */
  strong?: boolean;
};
export type RawWord = { text: string; start: number | null; end: number | null };

/** Sarvam sometimes cannot time a word. Share the space between its neighbours. */
export function fillMissingTimes(words: RawWord[], duration: number): Word[] {
  const out = words.map((w) => ({ ...w }));
  for (let i = 0; i < out.length; i++) {
    if (out[i].start !== null && out[i].end !== null) continue;
    let j = i;
    while (j < out.length && (out[j].start === null || out[j].end === null)) j++;
    const from = i > 0 ? out[i - 1].end! : 0;
    const to = Math.max(from, j < out.length ? out[j].start! : duration);
    // Not longer than 0.5 s per word, so one lost word does not stretch over a pause.
    const step = Math.min(0.5, (to - from) / (j - i));
    for (let k = i; k < j; k++) { out[k].start = from + (k - i) * step; out[k].end = from + (k - i + 1) * step; }
    i = j - 1;
  }
  return out as Word[];
}

/** Split speech into pieces the REST API accepts, only in pauses. Falls back to the largest gap. */
export function chunkSpeech(speech: Range[], duration: number, max = 28): Range[] {
  const pad = 0.2, out: Range[] = [];
  const parts = mergeRanges(speech.map((s) => ({ start: s.start - pad, end: s.end + pad })), duration)
    // Speech without any pause for longer than `max`: cut evenly, there is nothing better.
    .flatMap((s) => {
      const n = Math.ceil((s.end - s.start) / max), len = (s.end - s.start) / n;
      return Array.from({ length: n }, (_, i) => ({ start: s.start + i * len, end: s.start + (i + 1) * len }));
    });
  for (const s of parts) {
    const last = out.at(-1);
    if (last && s.end - last.start <= max) last.end = s.end;
    else out.push({ ...s });
  }
  return out;
}

const FILLERS = new Set(["hm", "hmm", "hmmm", "mm", "mmm", "um", "umm", "uh", "uhh", "uhm",
  "हम्म", "उम्म", "ହମ୍ମ", "ହମ୍", "ଉମ୍ମ", "ଉମ୍"]);
export const isFiller = (text: string) =>
  FILLERS.has(text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, ""));

const overlap = (a: Range, b: Range) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

/** Combine the voice detector with the transcript, so no transcribed word is ever cut away. */
export function speechWithWords(speech: Range[], unsure: Range[], words: Word[], duration: number) {
  const real = words.filter((w) => !isFiller(w.text));
  const saved = unsure.filter((u) => real.some((w) => overlap(u, w) > 0.05));
  const covered = [...speech, ...saved];
  // Judge by a fixed amount too: a badly timed long word must not bring a whole pause back.
  const missed = real.filter((w) =>
    covered.reduce((n, s) => n + overlap(s, w), 0) < Math.min(0.12, 0.3 * (w.end - w.start)))
    .map((w) => ({ start: w.start, end: Math.min(w.end, w.start + 1) }));
  // "Hmm" with clear space on both sides can go. Joined to a word, it stays in the sound.
  const fillers = words.filter((w, i) => isFiller(w.text)
    && w.start - (words[i - 1]?.end ?? -1) >= 0.15 && (words[i + 1]?.start ?? duration + 1) - w.end >= 0.15);
  return { speech: mergeRanges([...covered, ...missed], duration), extraRemove: fillers.map((w) => ({ start: w.start, end: w.end })) };
}

/** Move words to the cut video. Fillers and words that were removed disappear. */
export function wordsAfterCut<W extends Word>(words: W[], keep: Range[]): W[] {
  const total = keep.reduce((n, k) => n + k.end - k.start, 0);
  const out: W[] = [];
  let before = -Infinity;
  for (const w of words) {
    if (isFiller(w.text)) continue;
    const afterPause = w.start - before > 0.45;
    before = w.end;
    // Use the largest part of the word that survived.
    const part = keep.map((k) => ({ start: Math.max(k.start, w.start), end: Math.min(k.end, w.end) }))
      .sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
    if (!part || part.end <= part.start) continue;
    const start = mapTime(part.start, keep)!;
    out.push({ ...w, start, end: Math.min(total, start + part.end - part.start), afterPause });
  }
  // Times never go backwards.
  for (let i = 1; i < out.length; i++) {
    out[i].start = Math.max(out[i].start, out[i - 1].start);
    out[i].end = Math.max(out[i].end, out[i].start);
  }
  return out;
}
