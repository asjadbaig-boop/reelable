import assert from "node:assert/strict";
import { test } from "node:test";
import { makePages, visibleLength } from "../../shared/pages.ts";
import { chunkSpeech, fillMissingTimes, isFiller, speechWithWords, wordsAfterCut, type Word } from "../src/transcript.ts";

const w = (text: string, start: number, end: number): Word => ({ text, start, end });
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("words without a time share the space between their neighbours", () => {
  const n = { start: null, end: null };
  const r = fillMissingTimes([w("a", 1, 2), { text: "b", ...n }, { text: "c", ...n }, w("d", 2.6, 3)], 5);
  close(r[1].start, 2); close(r[1].end, 2.3); close(r[2].end, 2.6);
  close(fillMissingTimes([w("a", 1, 2), { text: "b", ...n }], 5)[1].end, 2.5);
  close(fillMissingTimes([{ text: "a", ...n }, w("b", 0.3, 1)], 5)[0].end, 0.3);
});
test("chunks stay under the limit and never split speech that fits", () => {
  const speech = Array.from({ length: 60 }, (_, i) => ({ start: i * 3, end: i * 3 + 2 }));
  const c = chunkSpeech(speech, 180);
  assert.ok(c.every((x) => x.end - x.start <= 28));
  for (const s of speech) assert.equal(c.filter((x) => x.start <= s.start && x.end >= s.end).length, 1);
});
test("70 s without a pause is still split under the limit", () => {
  const c = chunkSpeech([{ start: 0, end: 70 }], 70);
  assert.ok(c.length === 3 && c.every((x) => x.end - x.start <= 28) && c[2].end === 70);
});
test("fillers: hmm yes, real words no", () => {
  assert.ok(isFiller("Hmm,") && isFiller("हम्म") && isFiller("ହମ୍ମ।"));
  assert.ok(!isFiller("hum") && !isFiller("ହଁ") && !isFiller("haan") && !isFiller("हाँ"));
});
test("an unsure sound is kept only when the transcript has a word there", () => {
  const speech = [{ start: 0, end: 2 }, { start: 5, end: 7 }], unsure = [{ start: 3, end: 3.4 }];
  assert.equal(speechWithWords(speech, unsure, [w("haan", 3, 3.4)], 8).speech.length, 3);
  assert.equal(speechWithWords(speech, unsure, [w("hmm", 3, 3.4)], 8).speech.length, 2);
  assert.equal(speechWithWords(speech, unsure, [], 8).speech.length, 2);
});
test("a word the voice detector missed is protected", () => {
  assert.deepEqual(speechWithWords([{ start: 0, end: 2 }], [], [w("ji", 4, 4.3)], 8).speech[1], { start: 4, end: 4.3 });
});
test("a filler is cut only with space on both sides", () => {
  const s = [{ start: 0, end: 5 }];
  assert.equal(speechWithWords(s, [], [w("a", 0, 1), w("hmm", 1.5, 2), w("b", 2.5, 3)], 5).extraRemove.length, 1);
  assert.equal(speechWithWords(s, [], [w("a", 0, 1), w("hmm", 1.05, 2), w("b", 2.5, 3)], 5).extraRemove.length, 0);
});
test("word times move with the cut", () => {
  const r = wordsAfterCut([w("a", 1, 1.5), w("gone", 2.2, 2.8), w("hmm", 3, 3.2), w("b", 3.9, 4.5)],
    [{ start: 1, end: 2 }, { start: 4, end: 5 }]);
  assert.deepEqual(r.map((x) => x.text), ["a", "b"]);
  close(r[0].start, 0); close(r[1].start, 1); close(r[1].end, 1.5);
});
test("a new line starts where the speaker paused, even when the pause was cut out", () => {
  const r = wordsAfterCut([w("kariba", 1, 1.5), w("au", 5, 5.3), w("kana", 5.3, 5.6)], [{ start: 1, end: 1.6 }, { start: 4.9, end: 6 }]);
  assert.deepEqual(makePages(r).map((p) => p.words.length), [1, 2]);
});
test("lines break at pauses, sentence ends, and length, and never overlap", () => {
  const p = makePages([w("ek", 0, .3), w("do", .3, .6), w("teen.", .6, .9), w("chaar", .9, 1.2), w("paanch", 2.5, 3.2),
    w("bahutbahutlamba", 3.2, 4), w("shabd", 4, 4.6)]);
  assert.deepEqual(p.map((x) => x.words.map((y) => y.text).join(" ")), ["ek do teen.", "chaar", "paanch", "bahutbahutlamba", "shabd"]);
  p.forEach((x, i) => { if (i) assert.ok(x.start >= p[i - 1].end); });
});
test("a line never runs from one phrase into the next, and no short word is left alone", () => {
  const say = (texts: string, phrase: number, at: number, each = 0.4) => texts.split(" ").map((t, i) => ({ ...w(t, at + i * each, at + (i + 1) * each), phrase }));
  const lines = (words: Word[]) => makePages(words).map((p) => p.words.map((x) => x.text).join(" "));
  assert.deepEqual(lines([...say("Hi guys", 1, 0), ...say("this is my product", 2, 0.8)]), ["Hi guys", "this is my product"]);
  assert.deepEqual(lines(say("which has just been launched", 1, 0)), ["which has just", "been launched"]);
  assert.deepEqual(lines(say("we will share our details below", 1, 0)), ["we will share", "our details below"]);
  // A small word goes with the word after it.
  assert.deepEqual(lines(say("features and everything", 1, 0)), ["features", "and everything"]);
  assert.deepEqual(lines(say("This is a test video that I am doing", 1, 0)), ["This is", "a test video", "that I am doing"]);
  // Said very fast: one longer line instead of two that only flash up.
  assert.deepEqual(lines(say("They will all be added", 1, 0)), ["They will", "all be added"]); assert.deepEqual(lines(say("They will all be added", 1, 0, 0.11)), ["They will all be added"]);
});
test("Hindi and Odia letters with signs count as one", () => {
  assert.equal(visibleLength("नमस्ते") <= 4, true);
  assert.equal(visibleLength("ଶାଢ଼ୀ"), 2);
});
