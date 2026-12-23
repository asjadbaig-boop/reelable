// The three templates: what stands where, and when. Nothing is drawn here, only the plan of the pictures is checked.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Brand, type Plan } from "../../shared/plan.ts";
import { TEMPLATE_IDS, type Template } from "../../shared/reels.ts";
import type { FacePoint } from "../src/face.ts";
import { CAPTION, face, faceOnScreen, facePath, H, logoPlace, SAFE, usualFace, videoAt, W, windowIn, type Box } from "../src/layout.ts";
import { planPrompt, standardPlan } from "../src/planner.ts";
import { captionPages, coveredMoments, keyMoments } from "../src/render-reel.ts";
import { cuesFor, effectTrack } from "../src/sfx.ts";
import { fitPlan, type Scene } from "../src/timeline.ts";
import type { Word } from "../src/transcript.ts";
import { END, PACE, stage, type Story } from "../src/views.ts";

const seconds = 31.5, words: Word[] = Array.from({ length: 70 }, (_, i) => ({ text: i % 7 ? "word" : "quality", start: i * 0.45, end: i * 0.45 + 0.4, phrase: Math.floor(i / 5) }));
const full = Brand.parse({ businessName: "Shop", price: "₹3,000", offer: "Buy 1 Get 1 Free", phone: "1" }), analysis = { summary: "", weakTakes: [], productVisible: [], photos: [], concerns: [] };
/** Far away, usual, and so close that the face fills the picture. */
const FACES = { small: { w: 0.2, h: 0.16 }, usual: { w: 0.45, h: 0.36 }, huge: { w: 0.7, h: 0.56 } };
type Case = { brand?: Brand; photos?: number; logo?: boolean; size?: keyof typeof FACES; visible?: Scene["productVisible"]; x?: number; plan?: Partial<Plan> };
function reel(template: Template, c: Case = {}) {
  const { brand = full, photos = 1, logo = true, size = "usual", visible = [{ start: 4, end: 7.5 }, { start: 11, end: 12 }], x = 0.5 } = c;
  const faces: FacePoint[] = Array.from({ length: Math.floor(seconds * 6) }, (_, i) => ({ t: i / 6, x: x + Math.sin(i / 20) * 0.04, y: 0.45, ...FACES[size] }));
  const plan = { ...standardPlan({ words, seconds, analysis: { ...analysis, productVisible: visible.map((v) => ({ ...v, what: "" })) }, brand, photos }), heroWords: [{ fromWord: 20, toWord: 22, icon: "star" as const }], ...c.plan };
  const { timeline } = fitPlan(plan, { words, photos, brand, seconds, productVisible: visible, joins: [], opening: template === "shop_intro" && !!(brand.businessName || logo) });
  const pages = captionPages(words.map((w) => ({ ...w, doubt: "" })) as any, timeline.heroes), story: Story = { seconds, timeline, pages, productVisible: visible, faces, brand, photos, logo };
  const staging = stage(template, story), show = { ...staging, path: facePath(faces), joins: [] };
  return { ...staging, pages, faces, timeline, show, seen: faces.flatMap((f) => { const v = videoAt(show, f.t), box = v && faceOnScreen(f, v); return box && box.w > 0 ? [{ t: f.t, box }] : []; }) };
}
const apart = (a: Box, b: Box) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const none = Brand.parse({}), CASES: Case[] = [{}, { size: "small" }, { size: "huge" }, { size: "huge", x: 0.35 }, { photos: 0 }, { photos: 3, logo: false }, { brand: none }, { brand: none, logo: false, photos: 0 }, { brand: Brand.parse({ price: "₹10" }), visible: [] }, { brand: Brand.parse({ offer: "Free" }), visible: [{ start: 0, end: 30 }] }];
const each = (check: (r: ReturnType<typeof reel>, t: Template, c: Case, name: string) => void) => { for (const t of TEMPLATE_IDS) for (const c of CASES) check(reel(t, c), t, c, `${t} ${JSON.stringify(c)}`); };

test("the video is planned for every moment, and always fills its window", () => each((r, _, __, name) => {
  assert.equal(r.views[0].start, 0, name); assert.ok(Math.abs(r.views.at(-1)!.end - seconds) < 1e-6, name);
  r.views.forEach((v, i) => { if (i) assert.ok(Math.abs(v.start - r.views[i - 1].end) < 1e-6, `${name}: gap at ${v.start}`); assert.ok(v.end - v.start > 0.4, `${name}: ${v.end - v.start} s`); });
  for (let t = 0; t < seconds; t += 0.1) {
    const v = videoAt(r.show, t); if (!v) continue;
    assert.ok(v.x <= 0.01 && v.x + W * v.scale >= v.box.w - 0.01 && v.y <= 0.01, `${name} ${t.toFixed(1)} ${JSON.stringify(v)}`);
    const now = r.views.findLast((q) => q.start <= t)!;
    if (now.kind === "window" && t > now.start + now.move * 1.5) assert.ok(v.y + H * v.scale >= v.box.h - 0.01, `${name} ${t.toFixed(1)}`);
  }
}));
test("nothing ever stands on the face: no graphic and no caption, however close the camera is", () => each((r, t, _, name) => {
  const c = coveredMoments(t, r.seen, r.acts, r.pages, null); assert.deepEqual([c.graphics, c.captions], [[], []], name);
}));
test("the video makes room before a product comes in, also when one scene follows another at once", () => {
  for (const t of ["new_arrival", "shop_intro"] as const) for (const from of [7, 8, 10, 12, 15, 20, 28]) for (const size of ["small", "usual", "huge"] as const) {
    const name = `${t} ${size}, product at word ${from}`, showcases = [{ photo: 1, fromWord: from, toWord: from + 8, priceAtWord: from + 2, offerAtWord: from + 4 }];
    const r = reel(t, { size, visible: [], plan: { showcases, offerStrips: [], heroWords: from >= 15 ? [{ fromWord: from - 6, toWord: from - 4, icon: "star" }] : [] } }), a = r.acts.find((x) => x.kind === "product")!;
    assert.equal(r.timeline.heroes.length, from >= 15 ? 1 : 0, name);
    assert.ok(a.start - r.views.findLast((v) => v.start <= a.start)!.start >= PACE[t].lead - 0.01, name);
    assert.deepEqual(coveredMoments(t, r.seen, r.acts, r.pages, null).graphics, [], name);
  }
});
test("what stands there at the last word stays until the end card has covered it, only the name goes", () => {
  for (const t of ["new_arrival", "shop_intro"] as const) {
    const r = reel(t, { visible: [], plan: { offerStrips: [{ fromWord: 64, toWord: 70, show: "both" }], heroWords: [] } }), deal = r.acts.findLast((a) => a.kind === "deal")!;
    assert.ok(deal.start < seconds - 2 && deal.end - 0.35 > seconds + END[t].over, `${t} ${deal.end}`); for (const a of r.acts) if (a.kind === "head") assert.ok(a.end <= seconds + 1e-6, t);
  }
});
test("a window shows the whole face, and graphics stand beside the window, not on it", () => each((r, t, _, name) => {
  for (const f of r.faces) {
    const v = r.views.findLast((q) => q.start <= f.t + 1e-6)!; if (v.kind !== "window" || f.t < v.start + Math.max(0.5, v.move * 1.5)) continue;
    const place = videoAt(r.show, f.t)!, box = faceOnScreen(f, place), b = face(f), all = { w: Math.min(W, b.x + b.w) - Math.max(0, b.x), h: Math.min(H, b.y + b.h) - Math.max(0, b.y) };
    assert.ok(box.w * box.h >= all.w * all.h * place.scale ** 2 * 0.97, `${name} ${f.t.toFixed(1)}: ${Math.round(box.w * box.h / (all.w * all.h * place.scale ** 2) * 100)}%`);
    for (const a of r.acts) if (f.t >= a.start + PACE[t].late && f.t < a.end) assert.ok(apart(a.box, place.box), `${name} ${f.t.toFixed(1)}: ${a.kind} ${JSON.stringify([a.box, place.box])}`);
  }
}));
test("two graphics never share a place, and letters keep clear of the captions and of Instagram's buttons", () => each((r, t, _, name) => {
  for (const [i, a] of r.acts.entries()) {
    assert.ok(a.end > a.start && a.start >= 0 && (a.end <= seconds + 1e-6 || a.end > seconds + END[t].over), `${name} ${a.kind}`);
    if (a.kind !== "product") assert.ok(a.box.x >= SAFE.right && a.box.x + a.box.w <= W - SAFE.right && a.box.y >= SAFE.top - 30 && a.box.y + a.box.h <= CAPTION.top, `${name} ${a.kind} ${JSON.stringify(a.box)}`);
    for (const b of r.acts.slice(i + 1)) if (Math.min(a.end, b.end) - Math.max(a.start, b.start) > 0.01) assert.ok(apart(a.box, b.box), `${name}: ${a.kind} and ${b.kind} at ${Math.max(a.start, b.start)}`);
  }
}));
test("an empty field is hidden in every template", () => {
  for (const t of TEMPLATE_IDS) {
    const bare = reel(t, { brand: none, logo: false, photos: 0 }), price = reel(t, { brand: Brand.parse({ price: "₹10" }) }), offer = reel(t, { brand: Brand.parse({ offer: "Free" }) });
    assert.ok(bare.acts.every((a) => a.kind === "words"), `${t} ${bare.acts.map((a) => a.kind)}`);
    for (const a of price.acts) if (a.kind === "deal") assert.equal(a.offer, null); for (const a of offer.acts) if (a.kind === "deal") assert.equal(a.price, null);
    for (const r of [price, offer]) assert.ok(r.acts.some((a) => a.kind === "deal"), t);
  }
});
test("each template has its own pace: Offer cuts quickly, Shop intro stays calm, New arrival is in between", () => {
  const long = (t: Template) => { const v = reel(t).views; return { views: v, usual: v.map((x) => x.end - x.start).sort((a, b) => a - b)[v.length >> 1], shortest: Math.min(...v.map((x) => x.end - x.start)) }; };
  const quick = long("offer"), calm = long("shop_intro"), clean = long("new_arrival");
  assert.ok(quick.usual <= 2.7 && quick.shortest >= 0.9 && quick.views.every((v) => v.move === 0 && v.end - v.start < 4.2), JSON.stringify([quick.usual, quick.shortest]));
  assert.ok(calm.shortest >= 2.25 && calm.views.every((v) => v.move >= 1), String(calm.shortest));
  assert.ok(quick.views.length > calm.views.length && quick.views.length > clean.views.length); assert.ok(calm.views.every((v) => v.kind === "window"), "always on paper"); assert.ok(clean.views.some((v) => v.kind === "full"));
  // Offer: the picture changes only where a new line of captions starts, so no word is torn apart.
  const r = reel("offer"), starts = [...r.pages.map((p) => p.start), ...r.timeline.heroes.flatMap((h) => [h.start, h.end]), ...r.timeline.showcases.flatMap((h) => [h.start, h.end]), r.timeline.hook!.end];
  for (const v of r.views.slice(1)) assert.ok(starts.some((s) => Math.abs(s - v.start) < 1e-6), `cut at ${v.start}`);
});
test("the picture glides from one place to the next, without a jump", () => {
  for (const t of ["new_arrival", "shop_intro"] as const) {
    const r = reel(t), at = (s: number) => { const v = videoAt(r.show, s)!; return [v.box.x, v.box.y, v.box.w, v.box.h, v.x, v.y, v.scale * 1000]; };
    // From one picture to the next never more than a sixth of the whole way.
    for (const [i, v] of r.views.entries()) if (i) for (let s = v.start; s < v.start + v.move; s += 1 / 30) { const a = at(s), b = at(s + 1 / 30), from = at(v.start), to = at(v.start + v.move * 1.5); a.forEach((x, k) => assert.ok(Math.abs(b[k] - x) <= Math.abs(to[k] - from[k]) / 6 + 12, `${t} ${s.toFixed(2)} s: ${x} -> ${b[k]}`)); }
    for (const v of r.views.slice(1)) { const a = at(v.start - 1e-4), b = at(v.start + 1e-4); a.forEach((x, i) => assert.ok(Math.abs(b[i] - x) < 1, `${t} jump at ${v.start}`)); }
  }
});
test("a product that is held up gets a large picture", () => {
  const v = [{ start: 4, end: 9 }], at = (t: Template) => videoAt(reel(t, { visible: v }).show, 7)!;
  assert.equal(at("new_arrival").box.w, W); assert.ok(at("shop_intro").box.w > 650 && at("shop_intro").box.h / at("shop_intro").scale / H >= 0.66);
  assert.ok(reel("offer", { visible: v }).views.some((x) => x.kind === "full" && x.start >= 2.3 && x.end <= 10));
  const f = usualFace([{ t: 0, x: 0.5, y: 0.5, ...FACES.huge }]), w = windowIn({ x: 0, y: 0, w: 900, h: 900 }, f, "whole"); assert.ok(w.box.h / w.scale / H >= 0.66);
});
test("the logo over the video goes to the free corner, and waits while a face is there", () => {
  const at = (x: number, w: number, from: number, to: number) => Array.from({ length: Math.round((to - from) * 6) }, (_, i) => ({ t: from + i / 6, box: { x, y: 200, w, h: 500 } })), all = [{ start: 2, end: 10 }];
  assert.deepEqual(logoPlace(at(0, 500, 0, 10), all), { corner: "right", times: all }); assert.deepEqual(logoPlace(at(700, 380, 0, 10), all), { corner: "left", times: all });
  assert.deepEqual(logoPlace(at(100, 880, 0, 10), all).times, []);
  // Longer free on the right, but only in one of the two times in which the video fills the screen.
  const some = logoPlace(at(100, 880, 0, 6), [{ start: 0, end: 3 }, { start: 4, end: 10 }]); assert.equal(some.times.length, 1); assert.ok(some.times[0].start > 6 && some.times[0].start < 6.3 && some.times[0].end === 10);
  assert.deepEqual(logoPlace(at(0, 500, 0, 10), []).times, []);
});
test("sounds follow the movements of each template; hidden fields make no sound", () => {
  const cues = (t: Template, brand = full) => { const r = reel(t, { brand }); return cuesFor(t, r, seconds, brand); }, count = Object.fromEntries(TEMPLATE_IDS.map((t) => [t, cues(t).length]));
  assert.ok(count.offer > count.new_arrival && count.new_arrival > count.shop_intro, JSON.stringify(count));
  for (const t of ["new_arrival", "offer"] as const) assert.ok(cues(t, none).length < count[t]);
  assert.ok(cues("shop_intro").every((c) => c.effect === "whoosh" || c.effect === "ding"));
  for (const t of TEMPLATE_IDS) {
    const all = cues(t), long = seconds + END[t].seconds, track = effectTrack(all, long), peak = track.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert.ok(all.every((c) => c.t >= 0 && c.t < long)); assert.equal(track.length, Math.round(long * 48000)); assert.ok(peak > 0.02 && peak < 0.6, `${t} ${peak}`);
  }
});
test("the pictures for a look before drawing are in order and show start, middle and end", () => each((r, t, _, name) => {
  const k = keyMoments(t, r, r.pages, seconds); assert.ok(k.every((m, i) => i === 0 || m.t > k[i - 1].t), name); assert.equal(k[0].t, 0); assert.ok(k.at(-1)!.t > seconds + 2 && k.at(-1)!.t < seconds + END[t].seconds); assert.ok(k.length >= 6 && k.length < 60, name);
}));
test("an address changes nothing for the AI, so saved plans stay usable", () => {
  const input = { words, seconds, analysis, photos: 1 };
  assert.equal(planPrompt({ ...input, brand: { ...full, address: "Somewhere 1" } }), planPrompt({ ...input, brand: full })); assert.ok(!planPrompt({ ...input, brand: full }).includes("address"));
});
