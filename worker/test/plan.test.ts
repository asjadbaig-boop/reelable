import assert from "node:assert/strict";
import { test } from "node:test";
import { Brand, Plan, upgradePlan } from "../../shared/plan.ts";
import { cutPixels } from "../src/cutout.ts";
import { face, facePath, freeZone, head, logoPlace, pathAt, SAFE, touches, videoPlace, zoomAt, CAPTION, DEAL, PANEL, PRODUCT, W } from "../src/layout.ts";
import { explain, Plain } from "../src/plain.ts";
import { captionPages, inkOn, keyMoments, seenIn } from "../src/render-reel.ts";
import { otherPrice, removedRanges } from "../src/reel.ts";
import { standardPlan } from "../src/planner.ts";
import { cuesFor, effectTrack } from "../src/sfx.ts";
import { fitPlan, freePlaces, makeTimeline, mendPlan, oldNumbers, renumber, type Scene } from "../src/timeline.ts";
import type { Word } from "../src/transcript.ts";

const words: Word[] = Array.from({ length: 12 }, (_, i) => ({ text: `w${i + 1}`, start: i, end: i + 0.8 }));
const brand = Brand.parse({ price: "₹3,000", offer: "Buy 1 Get 1 Free" });
const plan: Plan = { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [],
  showcases: [{ photo: 1, fromWord: 5, toWord: 7, priceAtWord: 5, offerAtWord: 6 }], offerStrips: [], heroWords: [], zooms: [], highlightWords: [5], callToAction: "DM us to order", reason: "" };
const scene: Scene = { words, photos: 1, brand, seconds: 12, productVisible: [], joins: [3, 8] };
const problems = (p: Partial<Plan>, s: Partial<Scene> = {}) => makeTimeline({ ...plan, ...p }, { ...scene, ...s }).problems.join(" ");

test("a good plan has no problems and gets times", () => {
  const r = makeTimeline(plan, scene);
  assert.deepEqual(r.problems, []);
  assert.equal(r.timeline.hook?.text, "Buy 1 Get 1 Free");
  const [c] = r.timeline.showcases;
  assert.ok(Math.abs(c.start - 3.85) < 1e-9 && c.end >= 6.8 && c.price > c.start && c.offer >= c.price + 0.3 && c.offer <= c.end - 1);
});
const show1 = plan.showcases[0];
test("bad plans are refused with a reason", () => {
  assert.match(problems({ showcases: [{ ...show1, photo: 2 }] }), /photo 2 does not exist/);
  assert.match(problems({ showcases: [{ ...show1, toWord: 40 }] }), /do not exist/);
  assert.match(problems({ showcases: [{ ...show1, fromWord: 4, toWord: 12 }] }), /too long/);
  assert.match(problems({ showcases: [{ ...show1, fromWord: 9, toWord: 11 }] }), /end card follows/);
  assert.match(problems({ hook: { ...plan.hook, kickerFrom: 1, kickerTo: 2 } }), /said later/);
  assert.match(problems({ showcases: [] }), /At least one/);
  assert.match(problems({}, { productVisible: [{ start: 5, end: 5.5 }] }), /visible in the video/);
  assert.match(problems({ hook: { ...plan.hook, show: "quote", fromWord: 1, toWord: 9 } }), /at most 6/);
  assert.match(problems({ heroWords: [{ fromWord: 6, toWord: 7, icon: "star" }] }), /too close to showcase/);
  assert.match(problems({ heroWords: [{ fromWord: 1, toWord: 2, icon: "star" }] }), /during the hook/);
  assert.match(problems({ offerStrips: [{ fromWord: 10, toWord: 11, show: "both" }] }, { productVisible: [{ start: 9, end: 10 }] }), /offer strip 1: the product is visible/);
});
test("an empty brand field is hidden, not invented", () => {
  assert.equal(makeTimeline(plan, { ...scene, brand: Brand.parse({}) }).timeline.hook, null);
  assert.throws(() => Brand.parse({ prise: "10" }));
});
test("a zoom starts on its word, ends at a near cut, and stays out of the product scene", () => {
  const zooms = [{ fromWord: 9, toWord: 9, kind: "punch" as const }, { fromWord: 5, toWord: 6, kind: "slow" as const }, { fromWord: 10, toWord: 11, kind: "slow" as const }];
  const z = makeTimeline({ ...plan, zooms }, { ...scene, joins: [3, 9] }).timeline.zooms;
  assert.deepEqual(z.map((q) => [q.kind, q.hard]), [["punch", true], ["slow", true]].slice(0, z.length)); assert.equal(z[0].end, 9);
  assert.equal(zoomAt(z, z[0].start - 0.01), 1); assert.ok(zoomAt(z, z[0].start + 0.3) > 1.1); assert.equal(zoomAt(z, 9), 1);
});
test("Claude is told where a product scene fits", () => {
  assert.deepEqual(freePlaces({ words, seconds: 12, productVisible: [{ start: 6.5, end: 7 }] }).map((p) => [p.from, p.to]), [[4, 6]]);
});
test("a plan with a small slip is mended: scenes move to a free place, get a good length and keep apart", () => {
  const long: Word[] = Array.from({ length: 60 }, (_, i) => ({ text: `w${i + 1}`, start: i * 0.5, end: i * 0.5 + 0.4, phrase: Math.floor(i / 6) })), s = { ...scene, words: long, seconds: 30, joins: [], productVisible: [{ start: 10, end: 14 }] };
  const show = (fromWord: number, toWord: number) => ({ photo: 1, fromWord, toWord, priceAtWord: fromWord + 1, offerAtWord: toWord });
  const mended = (p: Partial<Plan>) => { const f = fitPlan(mendPlan({ ...plan, ...p }, s), s); assert.deepEqual(makeTimeline(f.plan, s).problems, []); return f; };
  // Too long; over the visible product; too late; numbers that do not exist.
  for (const bad of [show(30, 58), show(20, 30), show(55, 60), show(70, 90)]) {
    assert.ok(makeTimeline({ ...plan, showcases: [bad] }, s).problems.length); const { timeline: { showcases: [c] }, leftOut } = mended({ showcases: [bad] });
    assert.ok(c && c.start >= 2.3 && c.end <= 27.5 && c.end - c.start >= 2.4 && c.end - c.start <= 7 && !(c.start < 14 && c.end > 10), JSON.stringify(c)); assert.deepEqual(leftOut, []);
  }
  const both = mended({ showcases: [show(32, 40), show(34, 44)], offerStrips: [{ fromWord: 36, toWord: 60, show: "both" }] }); assert.deepEqual([both.timeline.showcases.length, both.timeline.strips.length], [2, 1]);
  // The scene takes the place of the first strip. That one goes, the second one stays where it is.
  const strips = mended({ showcases: [show(32, 40)], offerStrips: [{ fromWord: 34, toWord: 37, show: "price" }, { fromWord: 50, toWord: 56, show: "both" }] }); assert.deepEqual(strips.plan.offerStrips, [{ fromWord: 50, toWord: 56, show: "both" }]);
  // The owner's photo is never left out, also when the AI thinks it does not fit the video.
  const back = mended({ showcases: [] }); assert.deepEqual([back.timeline.showcases.length, back.plan.showcases[0].photo], [1, 1]); assert.deepEqual(mendPlan({ ...plan, showcases: [] }, { ...s, photos: 0 }).showcases, []);
  // Nothing fits anywhere: the scene goes, and nothing is forced.
  assert.deepEqual(mendPlan({ ...plan, showcases: [show(5, 9)] }, { ...s, productVisible: [{ start: 0, end: 30 }] }).showcases, []);
});
test("the standard plan keeps all rules, with and without photo, price and offer, and says nothing of its own", () => {
  const long: Word[] = Array.from({ length: 70 }, (_, i) => ({ text: i % 7 ? "word" : "quality", start: i * 0.45, end: i * 0.45 + 0.4, phrase: Math.floor(i / 5) })), seconds = 31.5, analysis = { summary: "", weakTakes: [], productVisible: [], photos: [], concerns: [] };
  for (const photos of [0, 1]) for (const b of [brand, Brand.parse({}), Brand.parse({ price: "₹10" })]) {
    const p = standardPlan({ words: long, seconds, analysis, brand: b, photos }), r = makeTimeline(p, { words: long, seconds, photos, brand: b, joins: [], productVisible: [] });
    assert.deepEqual(r.problems, []); assert.deepEqual([r.timeline.showcases.length, r.timeline.strips.length, r.timeline.hook?.text], [photos, b.price ? 1 : 0, b.offer || b.price || undefined]); assert.ok(p.zooms.length >= 3); Plan.parse(p);
  }
  assert.equal(standardPlan({ words: long.map((w, i) => i === 60 ? { ...w, text: "WhatsApp" } : w), seconds, analysis, brand, photos: 1 }).callToAction, "Message us to order");
});
test("an old plan with product cards still works", () => {
  const { showcases, offerStrips, heroWords, ...old } = plan, { kickerFrom, kickerTo, ...hook } = plan.hook;
  const p = Plan.parse(upgradePlan({ ...old, hook, productCards: [{ photo: 1, fromWord: 5, toWord: 7 }], zooms: [{ fromWord: 9, toWord: 10 }] }));
  assert.deepEqual(makeTimeline(p, scene).problems, []); assert.equal(upgradePlan(plan), plan);
});
test("word numbers follow a removed take", () => {
  const p = renumber({ ...plan, highlightWords: [2, 5] }, [1, 4, 5, 6, 7]);
  assert.deepEqual([p.showcases[0].fromWord, p.showcases[0].toWord, p.showcases[0].offerAtWord, p.highlightWords], [3, 5, 4, [3]]);
  const back = oldNumbers(p, [1, 4, 5, 6, 7]); assert.deepEqual([back.showcases, back.highlightWords, back.hook.kickerFrom], [plan.showcases, [5], 0]);
});
test("a removed take never touches the words around it", () => {
  const a = { weakTakes: [{ fromWord: 2, toWord: 3, kind: "repeat", reason: "", sure: 1 }] } as any;
  const [r] = removedRanges(a, words, [1]);
  assert.ok(r.start >= words[0].end && r.start <= words[1].start && r.end >= words[2].end && r.end <= words[3].start);
});

test("after a correction, what no longer fits is left out and the rest stays", () => {
  const early = { ...plan, heroWords: [{ fromWord: 2, toWord: 3, icon: "star" as const }, { fromWord: 9, toWord: 10, icon: "place" as const }] }, bare = Brand.parse({ price: "10" });
  assert.deepEqual(fitPlan(early, { ...scene, brand: bare }).leftOut, []);
  // Adding an offer brings the title at the start back, and it needs the place of the first large words.
  const f = fitPlan(early, scene);
  assert.deepEqual([f.problems, f.leftOut, f.timeline.heroes.length, f.timeline.showcases.length, f.timeline.hook?.text], [[], ["large words"], 1, 1, "Buy 1 Get 1 Free"]);
  assert.equal(early.heroWords.length, 2);
});
test("only the pieces in which something changed get a new name", () => {
  const box = { x: 0, y: 0, w: 1, h: 1 }, files = { v: "video", tile: "t", clean: "c", p: "photo" };
  const page = (text: string, start: number) => ({ start, end: start + 1, words: [{ text, start, end: start + 0.9, doubt: "not on the screen" }] });
  const reel = (o: { word?: string; price?: string; phone?: string; offer?: string } = {}): any => {
    const b = { businessName: "Shop", price: o.price ?? "10", offer: o.offer ?? "Free", phone: o.phone ?? "1" };
    return { video: "v", speechFrames: 600, frames: 720, path: [], joins: [], color: "#111111", ink: "#ffffff", callToAction: "x", brand: b, photos: [{ file: "p", width: 1, height: 1, cutout: true }],
      pages: [page("a", 6), page(o.word ?? "b", 14.5)], zones: { hook: box, strips: [], heroes: [] },
      logo: { tile: { file: "tile", width: 1, height: 1, tile: true }, clean: { file: "clean", width: 1, height: 1, tile: false }, corner: "left", times: [{ start: b.offer ? 2.35 : 0.05, end: 20.3 }] },
      timeline: { hook: b.offer ? { kind: "offer", text: b.offer, kicker: "", end: 2.3 } : null, showcases: [{ photo: 1, start: 8.5, end: 11, price: 9, offer: 10 }], strips: [], heroes: [], zooms: [] } };
  };
  const names = (p: any, f = files) => Array.from({ length: 12 }, (_, i) => JSON.stringify(seenIn(p, f, i * 60, i * 60 + 59))), first = names(reel());
  const changed = (n: string[]) => n.flatMap((x, i) => x === first[i] ? [] : [i]);
  assert.deepEqual(changed(names(reel())), []); assert.deepEqual(changed(names(reel({ word: "c" }))), [7]);
  assert.deepEqual(changed(names(reel({ price: "20" }))), [4, 5, 10, 11]); assert.deepEqual(changed(names(reel({ phone: "2" }))), [10, 11]);
  // Without an offer the title goes, so the logo comes in earlier.
  assert.deepEqual(changed(names(reel({ offer: "" }))), [0, 1, 2, 3, 4, 5, 10, 11]);
  assert.deepEqual(changed(names(reel(), { ...files, p: "other photo" })), [4, 5, 10, 11]); assert.equal(changed(names(reel(), { ...files, v: "other colours" })).length, 12);
});
test("a price that is said differently is pointed out, until one of the two is corrected", () => {
  assert.deepEqual(otherPrice("₹3,000", "it costs 3,000 rupees today"), []); assert.deepEqual(otherPrice("₹3,000", "worth ₹5,000 now only 3000 rupees"), []);
  assert.deepEqual(otherPrice("₹3,000", "come to our shop"), []); assert.deepEqual(otherPrice("", "only 2500 rupees"), []);
  assert.match(otherPrice("₹3,000", "only 2500 rupees, yes 2500 rupees")[0], /^Please check: you typed the price ₹3,000, but in the video ₹2,500 is said\.$/);
});
test("the owner reads plain words; only free problems are tried again by themselves", () => {
  const usage = [{ service: "x", what: "y", inputTokens: 1, outputTokens: 1, costUsd: 0.01 }];
  assert.deepEqual(explain(new Plain("Busy.\nerror 503 {json}", { again: true })), { text: "Busy.", retryIn: 60 });
  const useless = explain(new Plain("wrong form", { again: true, usage })); assert.match(useless.text, /₹0\.92.*Retry/); assert.equal(useless.retryIn, null);
  assert.match(explain(Object.assign(new Error("write"), { code: "ENOSPC" })).text, /disk/);
  const crash = explain(new Error("/Users/x/secret-path failed")); assert.ok(!crash.text.includes("secret-path") && crash.retryIn === 20);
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
    const v = videoPlace({ t: 0, piece: 0, x, y: 900, shift: 0, chin: 1300 }, card, zoom);
    assert.ok(v.x <= 0.01 && v.x + 1080 * v.scale >= v.box.w - 0.01 && v.y <= 0.01 && v.y + 1920 * v.scale >= v.box.h - 0.01);
  }
  assert.ok(PANEL.y + PANEL.h < CAPTION.top);
});
test("zooming never pushes the chin into the captions", () => {
  for (const y of [500, 800, 1000]) for (const zoom of [1.05, 1.14]) {
    const chin = y + 380, v = videoPlace({ t: 0, piece: 0, x: 540, y, shift: 0, chin }, 0, zoom);
    assert.ok(chin * v.scale + v.y <= Math.max(chin, CAPTION.top) + 0.01, `${y} ${zoom}`);
  }
});
test("graphics get the free room and stay in the safe area", () => {
  const low = Array.from({ length: 6 }, (_, i) => ({ t: i / 6, x: 0.45, y: 0.36, w: 0.45, h: 0.35 })), high = low.map((f) => ({ ...f, y: 0.62, w: 0.25, h: 0.2 }));
  for (const [faces, above] of [[low, false], [high, true]] as const) {
    const z = freeZone(faces, facePath(faces), [], [], 0, 1);
    assert.equal(z.y === SAFE.top, above); assert.ok(z.y >= SAFE.top && z.y + z.h <= CAPTION.top && z.x >= SAFE.left);
    assert.ok(faces.every((f) => above ? head(f).y >= z.y + z.h : face(f).y + face(f).h <= z.y));
  }
  assert.ok(DEAL.x + DEAL.w <= W - SAFE.right && DEAL.y + DEAL.h <= CAPTION.top && PRODUCT.x + PRODUCT.w < PANEL.x && PANEL.x + PANEL.w <= W - SAFE.left);
  const at = (x: number, w: number, from: number, to: number) => Array.from({ length: Math.round((to - from) * 6) }, (_, i) => ({ t: from + i / 6, box: { x, y: 200, w, h: 500 } }));
  assert.deepEqual(logoPlace(at(0, 500, 0, 10), 2, 10), { corner: "right", times: [{ start: 2, end: 10 }] }); assert.deepEqual(logoPlace(at(700, 380, 0, 10), 2, 10), { corner: "left", times: [{ start: 2, end: 10 }] });
  // A face that fills the picture: the logo waits until there is room, and a short gap is not worth it.
  assert.deepEqual(logoPlace(at(100, 880, 0, 10), 2, 10).times, []);
  const some = logoPlace([...at(100, 880, 0, 4), ...at(100, 880, 5, 6)], 2, 10); assert.equal(some.times.length, 1); assert.ok(some.times[0].start > 6 && some.times[0].start < 6.3 && some.times[0].end === 10);
});
test("large words replace the caption, and no line runs across them", () => {
  const w = words.map((x) => ({ ...x, start: x.start * 0.4, end: x.start * 0.4 + 0.35 })) as any, h = { start: 1.15, end: 2.6, icon: "none" as const, words: w.slice(3, 5), from: 4, to: 5 };
  const pages = captionPages(w, [h]), texts = pages.map((p) => p.words.map((x) => x.text).join(" "));
  assert.ok(!texts.join(" ").split(" ").some((x) => x === "w4" || x === "w5")); assert.ok(!texts.some((x) => x.includes("w3 w6")));
  assert.ok(pages.every((p) => p.end <= h.start + 1e-9 || p.start >= h.start)); assert.equal(texts.join(" ").split(" ").length, 10);
});
test("sounds follow the graphics; hidden fields make no sound; the track has the right length", () => {
  const { timeline } = makeTimeline(plan, scene), all = cuesFor(timeline, 12, { price: true, offer: true }), none = cuesFor(timeline, 12, { price: false, offer: false });
  assert.ok(all.some((c) => c.effect === "ding" && c.t === timeline.showcases[0].offer)); assert.ok(none.length < all.length && none.every((c) => c.t >= 0));
  const track = effectTrack(all, 15.8); assert.equal(track.length, 15.8 * 48000);
  const peak = track.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(peak > 0.02 && peak < 0.5, String(peak));
  assert.ok(keyMoments(timeline, [], 12).every((m, i, a) => i === 0 || m.t >= a[i - 1].t));
});
test("a plain background is removed, white inside the product stays; a busy one is refused", () => {
  const w = 60, h = 60, make = (f: (x: number, y: number) => number[]) => ({ w, h, data: Uint8Array.from(Array.from({ length: w * h }, (_, i) => [...f(i % w, Math.floor(i / w)), 255]).flat()) });
  const r = cutPixels(make((x, y) => x > 28 && x < 32 && y > 28 && y < 32 ? [255, 255, 255] : x > 14 && x < 45 && y > 14 && y < 45 ? [20, 60, 200] : [255, 255, 255]))!;
  assert.deepEqual(r.box, { x: 15, y: 15, w: 30, h: 30 }); assert.equal(r.data[(30 * w + 30) * 4 + 3], 255); assert.equal(r.data[3], 0);
  assert.equal(cutPixels(make((x, y) => [x * 4, y * 4, (x * y) % 255])), null);
});
test("small helpers", () => {
  assert.ok(touches({ x: 0, y: 0, w: 100, h: 100 }, { x: 40, y: 40, w: 5, h: 5 }));
  assert.ok(!touches({ x: 0, y: 0, w: 100, h: 100 }, { x: 0, y: 0, w: 8, h: 8 }));
  assert.equal(inkOn("#ff0030"), "#ffffff"); assert.equal(inkOn("#ffe000"), "#111111");
});
