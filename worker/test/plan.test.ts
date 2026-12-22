import assert from "node:assert/strict";
import { test } from "node:test";
import type { Plan } from "../../shared/plan.ts";
import { Brand } from "../../shared/plan.ts";
import { joinLanguages, lettersOf, readWords, writeWords } from "../src/language.ts";
import { facePath, head, pathAt, touches, videoPlace, CAPTION, PANEL } from "../src/layout.ts";
import { inkOn } from "../src/render-reel.ts";
import { removedRanges } from "../src/reel.ts";
import { makeTimeline, renumber, type Scene } from "../src/timeline.ts";
import type { Word } from "../src/transcript.ts";

const words: Word[] = Array.from({ length: 12 }, (_, i) => ({ text: `w${i + 1}`, start: i, end: i + 0.8 }));
const brand = Brand.parse({ price: "₹3,000", offer: "Buy 1 Get 1 Free" });
const plan: Plan = { hook: { show: "offer", fromWord: 1, toWord: 1 }, removeWeakTakes: [], productCards: [{ photo: 1, fromWord: 5, toWord: 7 }],
  zooms: [], highlightWords: [5], callToAction: "DM us to order", reason: "" };
const scene: Scene = { words, photos: 1, brand, seconds: 12, productVisible: [], joins: [3, 8] };
const problems = (p: Partial<Plan>, s: Partial<Scene> = {}) => makeTimeline({ ...plan, ...p }, { ...scene, ...s }).problems.join(" ");

test("a good plan has no problems and gets times", () => {
  const r = makeTimeline(plan, scene);
  assert.deepEqual(r.problems, []);
  assert.equal(r.timeline.hook?.text, "Buy 1 Get 1 Free");
  assert.ok(Math.abs(r.timeline.cards[0].start - 3.9) < 1e-9 && r.timeline.cards[0].end >= 6.8);
});
test("bad plans are refused with a reason", () => {
  assert.match(problems({ productCards: [{ photo: 2, fromWord: 5, toWord: 6 }] }), /photo 2 does not exist/);
  assert.match(problems({ productCards: [{ photo: 1, fromWord: 5, toWord: 40 }] }), /do not exist/);
  assert.match(problems({ productCards: [{ photo: 1, fromWord: 3, toWord: 12 }] }), /too long/);
  assert.match(problems({ productCards: [] }), /At least one/);
  assert.match(problems({}, { productVisible: [{ start: 5, end: 5.5 }] }), /visible in the video/);
  assert.match(problems({ hook: { show: "quote", fromWord: 1, toWord: 9 } }), /at most 6/);
});
test("an empty brand field is hidden, not invented", () => {
  assert.equal(makeTimeline(plan, { ...scene, brand: Brand.parse({}) }).timeline.hook, null);
  assert.throws(() => Brand.parse({ prise: "10" }));
});
test("a zoom fills the piece between two cuts", () => {
  assert.deepEqual(makeTimeline({ ...plan, zooms: [{ fromWord: 5, toWord: 5 }] }, scene).timeline.zooms, [{ start: 3, end: 8 }]);
});
test("word numbers follow a removed take", () => {
  const p = renumber({ ...plan, highlightWords: [2, 5] }, [1, 4, 5, 6, 7]);
  assert.deepEqual([p.productCards[0].fromWord, p.productCards[0].toWord, p.highlightWords], [3, 5, [3]]);
});
test("a removed take never touches the words around it", () => {
  const a = { weakTakes: [{ fromWord: 2, toWord: 3, kind: "repeat", reason: "", sure: 1 }] } as any;
  const [r] = removedRanges(a, words, [1]);
  assert.ok(r.start >= words[0].end && r.start <= words[1].start && r.end >= words[2].end && r.end <= words[3].start);
});

const heard = (text: string, language: any, sure = 0.95) => ({ n: 1, heard: "", text, language, sure, note: "" });
test("letters tell the language", () => {
  assert.deepEqual(["ମୁଁ", "मैं", "edit", "50", "ମୁଁ edit"].map(lettersOf), ["odia", "hindi", "english", null, null]);
});
test("each word keeps its own language and letters; disagreement is marked, not changed", () => {
  const w = [{ text: "ଏଡ଼ିଟ୍", start: 1, end: 1.5 }];
  assert.deepEqual([joinLanguages(w, [heard("edit", "english")], [])[0]].map((x) => [x.text, x.language, x.doubt]), [["edit", "english", ""]]);
  const phrase = { start: 0.8, end: 1.8, language: "hi-IN", words: [{ text: "मैं", start: 1, end: 1.5 }] };
  const d = joinLanguages([{ ...w[0], text: "ମୁଁ" }], [heard("ମୁଁ", "odia")], [phrase])[0];
  assert.equal(d.text, "ମୁଁ"); assert.match(d.doubt, /Hindi/);
  assert.match(joinLanguages(w, [heard("edit", "odia")], [])[0].doubt, /but wrote/);
  assert.match(joinLanguages(w, [heard("edit", "english", 0.4)], [])[0].doubt, /40%/);
  assert.throws(() => joinLanguages(w, [], []));
});
test("words.txt: reads back, accepts corrections, explains mistakes", () => {
  const w = joinLanguages([{ text: "ମୁଁ", start: 1, end: 2 }, { text: "x", start: 2, end: 3 }], [heard("ମୁଁ", "odia"), { ...heard("edit", "english", 0.3), n: 2 }], []);
  const file = writeWords(w, "demo");
  assert.deepEqual(readWords(file, 2), ["ମୁଁ", "edit"]);
  assert.deepEqual(readWords(file.replace("| ମୁଁ", "| मैं हूँ").replace("| edit", "|"), 2), ["मैं हूँ", ""]);
  assert.throws(() => readWords(file.replace(/^ {2}2 .*$/m, ""), 2), /word 2 is missing/);
  assert.throws(() => readWords(file.replace("  2 |", "  2 "), 2), /cannot be read/);
});

test("a close face is moved above the captions, and moves at a cut, not before it", () => {
  const far = { x: 0.5, y: 0.4, w: 0.3, h: 0.3 }, near = { x: 0.5, y: 0.55, w: 0.45, h: 0.38 };
  const faces = Array.from({ length: 24 }, (_, i) => ({ t: i / 6, ...(i < 12 ? far : near) }));
  const route = facePath(faces, [2]);
  assert.equal(pathAt(route, 1.99, [2]).shift, 0);
  const s = pathAt(route, 2.5, [2]).shift, h = head(faces[15]);
  assert.ok(h.y + h.h - s <= CAPTION.top, `${h.y + h.h - s}`);
});
test("the video always fills its window", () => {
  for (const x of [0, 540, 1080]) for (const card of [0, 0.3, 0.7, 1]) for (const zoom of [1, 1.07]) {
    const v = videoPlace({ t: 0, piece: 0, x, y: 900, shift: 0 }, card, zoom);
    assert.ok(v.x <= 0.01 && v.x + 1080 * v.scale >= v.box.w - 0.01 && v.y <= 0.01 && v.y + 1920 * v.scale >= v.box.h - 0.01);
  }
  assert.ok(PANEL.y + PANEL.h < CAPTION.top);
});
test("small helpers", () => {
  assert.ok(touches({ x: 0, y: 0, w: 100, h: 100 }, { x: 40, y: 40, w: 5, h: 5 }));
  assert.ok(!touches({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 8, h: 8 }));
  assert.equal(inkOn("#ff0030"), "#ffffff"); assert.equal(inkOn("#ffe000"), "#111111");
});
