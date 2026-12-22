import assert from "node:assert/strict";
import { test } from "node:test";
import { invertRanges, mapTime, mergeRanges, pausesToRemove, planCuts, type Range } from "../src/ranges.ts";

const o = { minSilence: 0.5, padding: 0.12 };
const r = (start: number, end: number): Range => ({ start, end });
const near = (a: Range[], b: Range[]) => {
  assert.equal(a.length, b.length, JSON.stringify(a));
  a.forEach((x, i) => { assert.ok(Math.abs(x.start - b[i].start) < 1e-9 && Math.abs(x.end - b[i].end) < 1e-9, JSON.stringify(a)); });
};

test("merge sorts, joins, clips and drops empty ranges", () => {
  near(mergeRanges([r(5, 6), r(-1, 2), r(2, 3), r(4, 4), r(9, 20)], 10), [r(0, 3), r(5, 6), r(9, 10)]);
});
test("invert gives the gaps", () => {
  near(invertRanges([r(1, 2), r(3, 10)], 10), [r(0, 1), r(2, 3)]);
  near(invertRanges([], 10), [r(0, 10)]);
  near(invertRanges([r(0, 10)], 10), []);
});
test("long pause is removed with padding on both sides", () => {
  near(pausesToRemove([r(0, 2), r(4, 6)], 6, o), [r(2.12, 3.88)]);
});
test("pause shorter than the limit stays, equal to the limit goes", () => {
  near(pausesToRemove([r(0, 2), r(2.49, 6)], 6, o), []);
  near(pausesToRemove([r(0, 2), r(2.5, 6)], 6, o), [r(2.12, 2.38)]);
});
test("dead time at start and end is trimmed even when short", () => {
  near(pausesToRemove([r(0.3, 5.7)], 6, o), [r(0, 0.18), r(5.82, 6)]);
});
test("dead time shorter than the padding stays", () => {
  near(pausesToRemove([r(0.1, 5.95)], 6, o), []);
});
test("padding bigger than the pause removes nothing", () => {
  near(pausesToRemove([r(0, 2), r(2.6, 6)], 6, { minSilence: 0.5, padding: 0.4 }), []);
});
test("no speech found keeps everything", () => {
  assert.deepEqual(planCuts([], 300, 30, o), { keep: [r(0, 300)], remove: [] });
});
test("extra ranges are removed too, and overlaps join", () => {
  const p = planCuts([r(0, 2), r(4, 10)], 300, 30, o, [r(3.5, 5), r(8, 9)]);
  assert.deepEqual(p.remove, [r(64, 150), r(240, 270)]);
  assert.deepEqual(p.keep, [r(0, 64), r(150, 240), r(270, 300)]);
});
test("random clips: speech and padding always survive, and nothing is lost or doubled", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 500; n++) {
    const speech: Range[] = [];
    let t = rnd() * 2;
    while (t < 20) { const e = t + 0.05 + rnd() * 2; speech.push(r(t, Math.min(e, 20))); t = e + rnd() * 1.5; }
    const p = planCuts(speech, 600, 30, o);
    const all = [...p.keep, ...p.remove].sort((a, b) => a.start - b.start);
    assert.equal(all[0].start, 0); assert.equal(all.at(-1)!.end, 600);
    all.forEach((x, i) => { if (i) assert.equal(x.start, all[i - 1].end); });
    for (const s of speech) for (const x of p.remove) {
      const a = Math.max(0, s.start - 0.12) * 30, b = Math.min(20, s.end + 0.12) * 30;
      assert.ok(x.end <= a + 1e-4 || x.start >= b - 1e-4, `cut touches speech: ${JSON.stringify({ s, x })}`);
    }
  }
});
test("mapTime moves times to the cut video", () => {
  const keep = [r(1, 3), r(5, 8)];
  assert.equal(mapTime(2, keep), 1); assert.equal(mapTime(5, keep), 2); assert.equal(mapTime(4, keep), null);
});
