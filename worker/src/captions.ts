// The captions. Always in English: what was said in English word for word, everything else as a faithful translation.
// Sarvam hears the words and their times, Claude writes the English. Plus the simple file where the owner corrects words.
import { z } from "zod";
import { askClaude } from "./claude.ts";
import type { Usage } from "./gemini.ts";
import { Plain } from "./plain.ts";
import type { Range } from "./ranges.ts";
import { isFiller, type Word } from "./transcript.ts";

/** A word that was heard, with its number. */
export type Heard = Word & { id: number };
/** One word of the captions. In reels made before the captions were English there is no `phrase`. */
export type SpokenWord = Word & { id: number; doubt: string };

export const English = z.object({ captions: z.array(z.object({
  from: z.int(), to: z.int(), english: z.string(), spokenInEnglish: z.boolean(), sure: z.number(), heard: z.string(), note: z.string(),
})) });
export type Caption = z.infer<typeof English>["captions"][number];

export const CAPTION_RULES = `You write the English captions for short videos in which shop owners in India talk to their customers. They speak English, Hindi, Odia or another language, often mixed. You cannot hear the recording. You get the words that a speech recogniser heard.

Cut the speech into short phrases, in the order they are spoken, each with one thought and at most 8 English words. A pause is a good place for a new phrase. Every word number belongs to exactly one phrase: the first phrase starts at 1, each next one starts right after the one before, and the last one ends at the last number.

For each phrase:
- from, to: the numbers of its words.
- english: the caption. It says only what is said in these words, so that it fits the voice.
  What was said in English stays exactly as it was said, word for word, in normal spelling. Do not improve it. Only sounds such as "um" are left out.
  Everything else: what it means, in plain and correct English, the way a person would say it. Be faithful: add nothing, leave nothing out, and use no stronger word than the speaker. "Achha" is "good", not "amazing".
  Numbers as digits, and never another number. Names of shops, people, places and brands in English letters, not translated.
  No commas and no full stops. Question marks and exclamation marks are fine. Capital letters only for names, "I" and the first word of a sentence, so a phrase that goes on with the sentence before it starts with a small letter.
  Empty when it is only noise.
- spokenInEnglish: true when the whole phrase was spoken in English, so the caption has the same words in the same order.
- sure: 0 to 1, how certain you are that the caption says what the speaker said. Be honest, because a person listens to the doubtful ones. Go below 0.85 only for a real doubt: a word that makes no sense there, a name you had to guess, or a second hearing that says something different.
- heard: empty when you are sure. Otherwise the recognised words of this phrase in simple English letters, such as "buxi bazaar mein".
- note: empty when you are sure. Otherwise one short sentence for the shop owner in simple English, saying what is not clear, such as: The name of the place is not clear. The shop owner sees only the caption and knows nothing about the recogniser or its second hearing.`;

/** `second`: what the recogniser heard when it listened again and translated by itself. */
export const englishPrompt = (words: Word[], second: string, shop: string) => `The words with their numbers and times in seconds. The times are right, but a word can be wrong, and English words may be written in Indian letters.
${words.map((w, i) => `${i + 1}. ${w.start.toFixed(2)}-${w.end.toFixed(2)} ${w.text}`).join("\n")}
${second ? `
The recogniser also listened a second time and translated by itself. This can show where a word above is wrong. Its wording is loose, so do not copy it:
${JSON.stringify(second)}
` : ""}${shop ? `
The name of the shop is written ${JSON.stringify(shop)}.
` : ""}
There are ${words.length} words. Write the captions.`;

/** Claude writes the English. An answer that does not fit the words is refused here, before it is remembered. */
export async function askEnglish(heard: Heard[], second: string, shop: string): Promise<{ value: Caption[]; usage: Usage }> {
  const a = await askClaude({ what: "English captions", schema: English, system: CAPTION_RULES, text: englishPrompt(heard, second, shop) });
  if (!a.value) throw new Plain(`Claude's English captions could not be used. ${a.problems.join(" ")}`, { usage: [a.usage] });
  try { makeLines(heard, a.value.captions); } catch (e) { throw new Plain((e as Error).message, { usage: [a.usage] }); }
  return { value: a.value.captions, usage: a.usage };
}

/** One phrase: which heard words it was made of (their numbers), and its English words. Without words it gets no caption. `said`: it was spoken in English. */
export type Line = { from: number; to: number; words: string[]; said: boolean; doubt: string };

/** The marks at the edge of a word go. A caption of a few words needs none, and they look wrong in large letters. */
const wordsOf = (english: string) => english.normalize("NFC").split(/\s+/).map((w) => w.replace(/^["“”(]+|[,.;:…"“”)]+$/g, "")).filter((w) => /[\p{L}\p{N}&%₹$]/u.test(w) && !isFiller(w));
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Checks the answer: every heard word must belong to exactly one phrase. A small slip is repaired and marked, more of them make the answer useless. */
export function makeLines(heard: Heard[], answer: Caption[]): Line[] {
  const out: Line[] = [], n = heard.length, doubtful = (l: Line) => { l.doubt ||= "Some words may be missing here."; };
  let at = 0, missed = 0;
  for (const c of [...answer].sort((a, b) => a.from - b.from)) {
    const from = Math.max(at + 1, c.from), to = Math.min(n, c.to), words = wordsOf(c.english), before = out.at(-1);
    if (to < from) { if (before && words.length) { before.words.push(...words); doubtful(before); } continue; }
    const unsure = c.sure < 0.85 ? [`Only ${Math.round(Math.max(0, c.sure) * 100)}% sure${c.note.trim() ? `: ${c.note.trim().replace(/\.$/, "")}` : ""}.`, plain(c.heard) && plain(c.heard) !== plain(c.english) ? `Heard: "${c.heard.trim()}"` : ""].filter(Boolean).join(" ") : "";
    const line: Line = { from, to, words, said: c.spokenInEnglish, doubt: unsure }, skipped = from - at - 1;
    // Skipped words go to the phrase before them, so no sound is without its place.
    if (skipped) { missed += skipped; if (before) { before.to = from - 1; doubtful(before); } else { line.from = 1; doubtful(line); } }
    out.push(line); at = to;
  }
  const last = out.at(-1);
  if (at < n) { missed += n - at; if (last) { last.to = n; doubtful(last); } }
  if (!last || missed > Math.max(2, n * 0.1)) throw new Error(`The English captions cover only ${n - missed} of ${n} words.`);
  return out;
}

/** The time in which a phrase is spoken, shared among its English words. Longer words get more. */
function share(heard: Heard[], words: string[]): Word[] {
  const runs: Range[] = [];
  for (const w of heard) { const l = runs.at(-1); if (l && w.start - l.end < 0.3) l.end = Math.max(l.end, w.end); else runs.push({ start: w.start, end: w.end }); }
  const total = runs.reduce((n, r) => n + r.end - r.start, 0), size = words.map((w) => w.length + 2), all = size.reduce((a, b) => a + b, 0);
  /** The moment after so many seconds of speaking. A word ends before a pause, and the next one starts after it. */
  const at = (seconds: number, end: boolean) => {
    for (const r of runs) { const long = r.end - r.start; if (end ? seconds <= long + 1e-6 : seconds < long - 1e-6) return Math.min(r.end, r.start + seconds); seconds -= long; }
    return runs.at(-1)!.end;
  };
  let done = 0;
  return words.map((text, i) => { const start = at(done / all * total, false); done += size[i]; return { text, start, end: at(done / all * total, true), afterPause: i === 0 && heard[0].afterPause }; });
}

/**
 * The English words with their times. `heard`: the words that were heard, or what is left of them after a cut, with their times there.
 * What was said in English: each word has its own time. In a translation the words come in another order, so only the time of the whole phrase is exact.
 */
export function placeWords(lines: Line[], heard: Heard[]): SpokenWord[] {
  let id = 0;
  return lines.flatMap((l, i) => {
    // Cuts are on whole pictures, so a tiny rest of a phrase that was cut out can still be there. It must not flash up.
    const first = id + 1, own = heard.filter((w) => w.id >= l.from && w.id <= l.to && w.end - w.start > 0.04);
    id += l.words.length;
    if (!own.length) return [];
    return (l.said && own.length === l.words.length ? own : share(own, l.words)).map((w, k) => ({ text: l.words[k], start: w.start, end: w.end, afterPause: !!w.afterPause, id: first + k, phrase: i + 1, doubt: l.doubt }));
  });
}

/** Only whole phrases can be cut out, because a word in a translation has no exact time. What covers less than two thirds of a phrase leaves it in. */
export function wholePhrases<T extends { fromWord: number; toWord: number }>(takes: T[], words: SpokenWord[]): T[] {
  const phrases = [...Map.groupBy(words.map((w, i) => ({ n: i + 1, phrase: w.phrase })), (w) => w.phrase).values()];
  return takes.flatMap((t) => {
    const cut = phrases.filter((p) => p.filter((w) => w.n >= t.fromWord && w.n <= t.toWord).length * 3 >= p.length * 2).flat();
    return cut.length ? [{ ...t, fromWord: cut[0].n, toWord: cut.at(-1)!.n }] : [];
  });
}

/** The captions as a numbered list for a question to an AI. */
export const listed = (words: Word[]) => words.map((w, i) => `${i && w.phrase !== words[i - 1].phrase ? "\n" : ""}${i + 1}. ${w.start.toFixed(2)}-${w.end.toFixed(2)} ${w.text}${w.afterPause ? "  (after a pause)" : ""}`).join("\n");
export const ABOUT_WORDS = "They are in English. Where the speaker used another language they are a translation, and the time of a single word is only roughly right. An empty line separates two phrases.";

const HELP = (name: string) => `# CORRECT THE CAPTIONS HERE. Then save and run:   npm run rerender -- ${name}
# It costs nothing.
#
# - Change only the text after the last  |  sign.
# - Two words on one line are fine. To hide a word, remove its text but keep the line.
# - CHECK marks a doubtful place. The reason is in the line above it.
`;

export function writeWords(words: SpokenWord[], name: string): string {
  return HELP(name) + words.map((w, i) => {
    const starts = !i || !w.phrase || w.phrase !== words[i - 1].phrase;
    return `${starts ? "\n" : ""}${starts && w.doubt ? `#    ${w.doubt.replace(/\s+/g, " ")}\n` : ""}${String(i + 1).padStart(3)} | ${w.start.toFixed(2).padStart(6)} s | ${w.doubt ? "CHECK" : "     "} | ${w.text}\n`;
  }).join("");
}

/** Reads the corrected file. Times stay as they were. Returns one text per word ("" = hidden). */
export function readWords(file: string, count: number): string[] {
  const out: (string | undefined)[] = Array(count);
  file.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith("#")) return;
    // Files of older reels have the language of the word in the third column.
    const parts = line.split("|"), n = Number(parts[0]), text = parts.slice(/^\s*(odia|hindi|english)\s*$/.test(parts[2] ?? "") ? 4 : 3);
    if (!text.length || !Number.isInteger(n) || n < 1 || n > count)
      throw new Error(`words.txt line ${i + 1} cannot be read: "${line.trim()}". Change only the text after the last | sign.`);
    if (out[n - 1] !== undefined) throw new Error(`words.txt: word ${n} is there twice.`);
    out[n - 1] = text.join("|").trim().normalize("NFC");
  });
  const missing = out.findIndex((x) => x === undefined);
  if (missing >= 0 || out.length !== count) throw new Error(`words.txt: word ${missing + 1} is missing. To hide a word, leave its text empty but keep the line.`);
  return out as string[];
}
