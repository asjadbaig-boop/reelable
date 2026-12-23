// The English captions: joining the answer of the AI with the words that were heard. Costs nothing.
import assert from "node:assert/strict";
import { test } from "node:test";
import { makePages } from "../../shared/pages.ts";
import { listed, englishPrompt, linesWithoutClaude, makeLines, placeWords, readWords, takesInCaptions, writeWords, type Caption, type Heard } from "../src/captions.ts";
import { mockAnalysis, mockEnglish, mockPlan } from "../src/mock.ts";
import { planCuts } from "../src/ranges.ts";
import { onlyWords, removedRanges } from "../src/reel.ts";
import { mockTranscript } from "../src/sarvam.ts";
import { wordsAfterCut } from "../src/transcript.ts";

const say = (from: number, to: number, english: string, more: Partial<Caption> = {}): Caption => ({ from, to, english, spokenInEnglish: true, sure: 0.95, heard: "", note: "", ...more });
const translated = { spokenInEnglish: false };
/** Words of 0.4 s, one after the other. `pauses`: a second of silence before these words. */
const spoken = (n: number, pauses: number[] = []): Heard[] => { let t = 0; return Array.from({ length: n }, (_, i) => { if (pauses.includes(i + 1)) t += 1; const start = t; t += 0.4; return { id: i + 1, text: `शब्द${i + 1}`, start, end: t }; }); };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
const texts = (words: { text: string }[]) => words.map((w) => w.text).join(" ");

test("what was said in English keeps the time of each word; a translation shares the time of its phrase", () => {
  const heard = spoken(8, [6]), lines = makeLines(heard, [say(1, 2, "Hi guys"), say(3, 8, "this is a very good quality saree from our shop", translated)]), words = placeWords(lines, heard);
  assert.equal(texts(words), "Hi guys this is a very good quality saree from our shop"); assert.deepEqual(words.map((w) => w.id), words.map((_, i) => i + 1));
  assert.deepEqual(words.slice(0, 2).map((w) => [w.start, w.end, w.phrase]), [[0, 0.4, 1], [0.4, 0.8, 1]]);
  const second = words.slice(2);
  close(second[0].start, heard[2].start); close(second.at(-1)!.end, heard[7].end);
  assert.ok(second.every((w, i) => w.end > w.start && w.phrase === 2 && (!i || w.start >= second[i - 1].end - 1e-6)));
  // Nothing starts in the pause between word 5 and word 6.
  assert.ok(second.every((w) => w.start < heard[4].end || w.start >= heard[5].start - 1e-6));
});
test("a translation with as many words as the speech does not take the times of single words", () => {
  // "relevel ... application ke liye" with a long pause, as in the first test video. "for" must not stand alone on a line.
  const heard = spoken(4, [2]), times = (more: Partial<Caption>) => placeWords(makeLines(heard, [say(1, 4, "for the Reelable application", more)]), heard).map((w) => w.start), own = heard.map((w) => w.start);
  assert.notDeepEqual(times(translated), own); assert.deepEqual(times({}), own);
  const cut = wordsAfterCut(heard, [{ start: 0, end: 0.52 }, { start: 1.28, end: 3 }]);
  assert.deepEqual(makePages(placeWords(makeLines(heard, [say(1, 4, "for the Reelable application", translated)]), cut)).map((p) => texts(p.words)), ["for the Reelable", "application"]);
});
test("only ? and ! stay at the edge of a word; numbers, prices and names stay whole; hmm goes", () => {
  const words = (english: string) => makeLines(spoken(1), [say(1, 1, english)])[0].words;
  assert.deepEqual(words('Um, it is "only" ₹3,000, OK?'), ["it", "is", "only", "₹3,000", "OK?"]);
  assert.deepEqual(words("Mom & Dad's T-shirt – 50% off."), ["Mom", "&", "Dad's", "T-shirt", "50%", "off"]);
});
test("a doubtful phrase is marked with its reason and with what was heard", () => {
  const [a, b, c] = makeLines(spoken(6), [say(1, 2, "in Buxi Bazar", { sure: 0.6, note: "The name of the place.", heard: "buxi bazaar mein" }), say(3, 4, "please check", { sure: 0.5, heard: "Please, check!" }), say(5, 6, "thank you")]);
  assert.equal(a.doubt, 'Only 60% sure: The name of the place. Heard: "buxi bazaar mein"'); assert.equal(b.doubt, "Only 50% sure."); assert.equal(c.doubt, "");
});
test("every heard word gets a place: small slips are repaired and marked, a useless answer is refused", () => {
  const heard = spoken(30), ranges = (a: Caption[]) => makeLines(heard, a).map((l) => [l.from, l.to, !!l.doubt]);
  assert.deepEqual(ranges([say(1, 10, "one"), say(11, 30, "two")]), [[1, 10, false], [11, 30, false]]);
  assert.deepEqual(ranges([say(11, 30, "two"), say(1, 10, "one")]), [[1, 10, false], [11, 30, false]]);
  assert.deepEqual(ranges([say(2, 10, "one"), say(12, 29, "two")]), [[1, 11, true], [12, 30, true]]);
  assert.deepEqual(ranges([say(1, 12, "one"), say(10, 99, "two")]), [[1, 12, false], [13, 30, false]]);
  const lost = makeLines(heard, [say(1, 30, "one"), say(4, 5, "two")]); assert.deepEqual([lost.length, lost[0].words, !!lost[0].doubt], [1, ["one", "two"], true]);
  assert.throws(() => makeLines(heard, [say(1, 20, "one")]), /20 of 30/); assert.throws(() => makeLines(heard, []), /0 of 30/);
});
test("noise gets no caption, and the numbers of the other words stay right", () => {
  const heard = spoken(6), words = placeWords(makeLines(heard, [say(1, 2, "Hi guys"), say(3, 4, " "), say(5, 6, "thank you")]), heard);
  assert.deepEqual(words.map((w) => [w.text, w.id, w.phrase]), [["Hi", 1, 1], ["guys", 2, 1], ["thank", 3, 3], ["you", 4, 3]]);
});
test("a phrase that is cut out takes its caption with it, and nothing of it flashes up", () => {
  // The phrases touch each other, and the cut falls between two pictures.
  const heard = spoken(9).map((w) => ({ ...w, start: w.start + 0.011, end: w.end + 0.011 })), lines = makeLines(heard, [say(1, 3, "Hi guys look"), say(4, 6, "this is my newest one here"), say(7, 9, "thank you all")]), words = placeWords(lines, heard);
  const gone = removedRanges({ weakTakes: [{ fromWord: 4, toWord: 9 }] } as any, words, [1]); assert.equal(texts(words.slice(3, 9)), "this is my newest one here");
  const { keep } = planCuts([{ start: 0, end: 4 }], 120, 30, { minSilence: 0.5, padding: 0.12 }, gone), left = placeWords(lines, wordsAfterCut(heard, keep.map((k) => ({ start: k.start / 30, end: k.end / 30 }))));
  assert.equal(texts(left), "Hi guys look thank you all"); assert.deepEqual(left.map((w) => w.id), [1, 2, 3, 10, 11, 12]);
});
test("only whole phrases can be cut out, and they get the numbers of the caption words", () => {
  // Three heard words each, but two, four and three English ones.
  const heard = spoken(9), lines = makeLines(heard, [say(1, 3, "one two"), say(4, 6, "four five and six"), say(7, 9, "seven eight nine")]), words = placeWords(lines, heard);
  const cut = (fromWord: number, toWord: number) => takesInCaptions([{ fromWord, toWord }], lines, words).map((t) => [t.fromWord, t.toWord]);
  assert.deepEqual([cut(4, 6), cut(4, 7), cut(4, 5), cut(5, 5), cut(1, 6), cut(40, 50)], [[[3, 6]], [[3, 6]], [[3, 6]], [], [[1, 6]], []]);
});
test("without Claude: spoken English stays as it was heard, and what was heard differently the second time is marked", () => {
  const heard = ["Hi", "guys,", "this", "is", "my", "relevel", "app"].map((text, i) => ({ id: i + 1, text, start: i * 0.4 + (i > 1 ? 1 : 0), end: i * 0.4 + 0.35 + (i > 1 ? 1 : 0) }));
  const lines = linesWithoutClaude(heard, [{ start: 0, text: "Hi guys. This is my Reelable app." }]), words = placeWords(lines, heard);
  assert.deepEqual(lines.map((l) => [l.words.join(" "), !!l.doubt]), [["Hi guys", false], ["this is my relevel app", true]]); assert.match(lines[1].doubt, /relevel/);
  assert.deepEqual(words.map((w) => w.start), heard.map((w) => w.start));
});
test("without Claude: Sarvam's translation is shared out over the speech, a new line starts in a pause, and every line is marked", () => {
  const heard = spoken(14, [4, 9]), lines = linesWithoutClaude(heard, [{ start: 0, text: "Hello friends. This saree is very new, and it is really very good to wear at home." }]);
  assert.deepEqual([lines[0].from, lines.at(-1)!.to], [1, 14]); assert.ok(lines.every((l, i) => l.doubt && !l.said && (!i || l.from === lines[i - 1].to + 1)));
  assert.equal(lines.flatMap((l) => l.words).join(" "), "Hello friends This saree is very new and it is really very good to wear at home"); assert.ok(lines.every((l) => l.words.length <= 7));
  assert.equal(lines[1].from, 4); makeLines(heard, lines.map((l) => say(l.from, l.to, l.words.join(" "))));
  // Two pieces of sound: the words of the second one never come before it starts. More lines than words are joined.
  const two = linesWithoutClaude(heard, [{ start: 0, text: "First part." }, { start: heard[8].start - 0.1, text: "Second. Part. Of. The. Sound. Is. Long." }]); assert.deepEqual([two[0].to, two[1].from, two.at(-1)!.to], [8, 9, 14]);
  assert.deepEqual(linesWithoutClaude(heard, [{ start: 0, text: "" }]), []);
});
test("hmm gets no number, and its sound goes; every other word lasts at least a moment", () => {
  const w = (text: string, start: number, end: number) => ({ text, start, end });
  const { words, gone } = onlyWords([w("एक", 0, 1), w("हम्म", 1.5, 2), w("दो", 2.5, 2.5), w("तीन", 3, 3.4)], [{ start: 0, end: 4 }], 4);
  assert.deepEqual(words.map((x) => [x.text, x.id, x.end - x.start > 0.09]), [["एक", 1, true], ["दो", 2, true], ["तीन", 3, true]]);
  assert.deepEqual(gone, [{ start: 1.5, end: 2 }]);
});
test("the questions to the AI show numbers, times and phrases, and the name of the shop as it was typed", () => {
  const heard = spoken(4), words = placeWords(makeLines(heard, [say(1, 2, "Hi guys"), say(3, 4, "look here")]), heard);
  assert.equal(listed(words), "1. 0.00-0.40 Hi\n2. 0.40-0.80 guys\n\n3. 0.80-1.20 look\n4. 1.20-1.60 here");
  assert.match(englishPrompt(heard, "Hi guys\nlook here", 'Rani "Silk"'), /\n4\. 1\.20-1\.60 शब्द4\n[^]*"Hi guys\\nlook here"[^]*written "Rani \\"Silk\\""[^]*There are 4 words\./);
  assert.doesNotMatch(englishPrompt(heard, "", ""), /second time|name of the shop/);
});
test("sample captions say that they are samples, in lines that fit", () => {
  const { words: heard } = onlyWords(mockTranscript([{ start: 0, end: 7 }, { start: 8, end: 20 }]).words, [], 20), words = placeWords(makeLines(heard, mockEnglish(heard)), heard);
  assert.deepEqual([...new Set(makePages(words).slice(0, 4).map((p) => texts(p.words)))], ["Sample caption only", "Not your real words"]);
  assert.ok(words.some((w) => w.doubt)); const [large] = mockPlan(words, 1).heroWords; assert.equal(new Set(words.slice(large.fromWord - 1, large.toWord).map((w) => w.phrase)).size, 1);
  assert.deepEqual(takesInCaptions(mockAnalysis(1).weakTakes, makeLines(heard, mockEnglish(heard)), words), []);
});
test("words.txt: reads back, accepts corrections, explains mistakes, and still reads the files of older reels", () => {
  const heard = spoken(3), words = placeWords(makeLines(heard, [say(1, 2, "Hi guys"), say(3, 3, "saree", { sure: 0.3, note: "unclear" })]), heard), file = writeWords(words, "demo");
  assert.match(file, /rerender -- demo/); assert.match(file, /# {4}Only 30% sure: unclear\.\n {2}3 \| +0\.80 s \| CHECK \| saree\n$/);
  assert.deepEqual(readWords(file, 3), ["Hi", "guys", "saree"]);
  assert.deepEqual(readWords(file.replace("| Hi", "| Hello you").replace("| guys", "|"), 3), ["Hello you", "", "saree"]);
  assert.throws(() => readWords(file.replace(/^ {2}2 .*$/m, ""), 3), /word 2 is missing/); assert.throws(() => readWords(file.replace("  2 |", "  2 "), 3), /cannot be read/);
  assert.deepEqual(readWords("# old\n\n  1 |   0.35 s | hindi   |       | नमस्ते\n\n#    reason\n  2 |   1.65 s | english | CHECK | T-shirt | XL\n  3 |   2.00 s | odia    |       |\n", 3), ["नमस्ते", "T-shirt | XL", ""]);
});
