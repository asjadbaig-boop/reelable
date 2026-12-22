// Which language is each word, and its own letters. Plus the simple file where the owner corrects words.
import { z } from "zod";
import type { Word } from "./transcript.ts";

export const LANGUAGES = ["odia", "hindi", "english"] as const;
export type Language = (typeof LANGUAGES)[number];
export type SpokenWord = Word & { language: Language; doubt: string; id: number };

/** The language that the letters belong to. Null for only digits or signs, or for a mix. */
export function lettersOf(text: string): Language | null {
  const found = [/\p{Script=Oriya}/u.test(text) && "odia", /\p{Script=Devanagari}/u.test(text) && "hindi",
    /\p{Script=Latin}/u.test(text) && "english"].filter(Boolean) as Language[];
  return found.length === 1 ? found[0] : null;
}

const HELP = (name: string) => `# CORRECT THE WORDS HERE. Then save and run:   npm run rerender -- ${name}
# It costs nothing.
#
# - Change only the text after the last  |  sign.
# - Write each word in the letters of the language it was spoken in:
#   Odia = ଓଡ଼ିଆ     Hindi = हिन्दी     English = English
# - Two words on one line are fine. An empty line of text hides the word.
# - CHECK marks a doubtful word. The reason is in the line above it.
`;

export function writeWords(words: SpokenWord[], name: string): string {
  return HELP(name) + words.map((w, i) => `${w.doubt ? `\n#    ${w.doubt.replace(/\s+/g, " ")}` : ""}
${String(i + 1).padStart(3)} | ${w.start.toFixed(2).padStart(6)} s | ${w.language.padEnd(7)} | ${w.doubt ? "CHECK" : "     "} | ${w.text}`).join("") + "\n";
}

/** Reads the corrected file. Times stay as they were. Returns one text per word ("" = hidden). */
export function readWords(file: string, count: number): string[] {
  const out: (string | undefined)[] = Array(count);
  file.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim() || line.trim().startsWith("#")) return;
    const parts = line.split("|"), n = Number(parts[0]);
    if (parts.length < 5 || !Number.isInteger(n) || n < 1 || n > count)
      throw new Error(`words.txt line ${i + 1} cannot be read: "${line.trim()}". Change only the text after the last | sign.`);
    if (out[n - 1] !== undefined) throw new Error(`words.txt: word ${n} is there twice.`);
    out[n - 1] = parts.slice(4).join("|").trim().normalize("NFC");
  });
  const missing = out.findIndex((x) => x === undefined);
  if (missing >= 0 || out.length !== count) throw new Error(`words.txt: word ${missing + 1} is missing. To hide a word, leave its text empty but keep the line.`);
  return out as string[];
}

export const HeardWords = z.object({ words: z.array(z.object({
  n: z.int(), heard: z.string(), language: z.enum(LANGUAGES), text: z.string(), sure: z.number().min(0).max(1), note: z.string(),
})) });

export type Phrase = { start: number; end: number; language: string | null; words: Word[] };
const LANGUAGE_CODES: Record<string, Language> = { "od-IN": "odia", "hi-IN": "hindi", "en-IN": "english" };
const NAMES = { odia: "Odia", hindi: "Hindi", english: "English" };
const plain = (t: string) => t.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const overlap = (a: Word, b: Word) => Math.min(a.end, b.end) - Math.max(a.start, b.start);

const WROTE = {
  odia: "it wrote everything in Odia letters, and it may have changed a Hindi word into an Odia one",
  hindi: "it was told to expect Hindi: it wrote everything in Devanagari, also the English words, and it may have changed an Odia word into a Hindi one",
};
export const languagePrompt = (words: Word[], main: "odia" | "hindi" = "odia") => `The speaker is from Odisha, India and mixes Odia, Hindi and English, sometimes inside one sentence.
A speech recogniser found these words. The times are right, but ${WROTE[main]}.

${words.map((w, i) => `${i + 1}. ${w.start.toFixed(2)}-${w.end.toFixed(2)} s: ${w.text}`).join("\n")}

Listen to each word at its time. Return exactly one entry per number, in order:
- heard: the sounds you hear, in simple English letters
- language: the language that word was spoken in, judged from sound and grammar
- text: the word exactly as spoken. Odia in Odia script, Hindi in Devanagari, English in English letters with normal English spelling. Numbers as spoken words. Never translate or tidy up.
- sure: 0 to 1, how certain you are of both the word and its language. Be honest, because a person checks the doubtful ones.
- note: empty, or a short reason when you are not sure.`;

/**
 * Put the answers together. Sarvam gives the times, Gemini the language and letters. A second hearing,
 * phrase by phrase, is only used to find doubtful words, never to change one silently.
 */
export function joinLanguages(words: Word[], heard: z.infer<typeof HeardWords>["words"], phrases: Phrase[]): SpokenWord[] {
  const answer = new Map(heard.map((h) => [h.n, h])), missing = words.filter((_, i) => !answer.has(i + 1)).length;
  if (missing > words.length * 0.1) throw new Error(`The language check returned ${words.length - missing} of ${words.length} words.`);
  return words.map((w, i) => {
    const h = answer.get(i + 1);
    // In a long clip the checker sometimes skips a word. Then the owner has a look.
    if (!h) return { ...w, id: i + 1, language: lettersOf(w.text) ?? "odia", doubt: "the checker skipped this word" };
    const text = h.text.trim().normalize("NFC"), doubts: string[] = [];
    // The letters must belong to the language. If not, keep what Sarvam wrote and ask the owner.
    const right = lettersOf(text) === h.language;
    if (!right) doubts.push(`the checker said ${NAMES[h.language]} but wrote "${text}"`);
    if (h.sure < 0.85) doubts.push(`only ${Math.round(h.sure * 100)}% sure${h.note ? `: ${h.note}` : ""}`);
    const ph = phrases.find((p) => (w.start + w.end) / 2 >= p.start && (w.start + w.end) / 2 < p.end);
    const other = ph?.words.filter((o) => overlap(o, w) > 0.4 * Math.min(o.end - o.start, w.end - w.start)) ?? [];
    const said = other.map((o) => o.text).join(" "), letters = lettersOf(said);
    if (letters && letters !== h.language) doubts.push(`a second hearing wrote ${NAMES[letters]} "${said}"`);
    else if (letters && other.length === 1 && plain(said) !== plain(text) && plain(said) !== plain(w.text)) doubts.push(`a second hearing wrote "${said}"`);
    else if (!letters && !other.length && ph) {
      const l = LANGUAGE_CODES[ph.language ?? ""];
      if (l && l !== h.language && h.language !== "english") doubts.push(`a second hearing thought this phrase was ${NAMES[l]}`);
    }
    return { ...w, id: i + 1, text: right ? text : w.text, language: right ? h.language : lettersOf(w.text) ?? h.language, doubt: doubts.join("; ") };
  });
}
