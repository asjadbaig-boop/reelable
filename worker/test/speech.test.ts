import assert from "node:assert/strict";
import { test } from "node:test";
import { PRESETS } from "../src/cut.ts";
import { rangesFromWindows } from "../src/speech.ts";

const STEP = 0.032, N = 100;
/** Quiet room at -50 dB; fill in windows as [from, to, voice probability, level, pitch]. */
function detect(parts: [number, number, number, number, number][], o = PRESETS.normal) {
  const p = Array(N).fill(0.03), l = Array(N).fill(-50), h = Array(N).fill(0.2);
  for (const [a, b, pr, lv, pi] of parts) for (let i = a; i < b; i++) { p[i] = pr; l[i] = lv; h[i] = pi; }
  return rangesFromWindows(p, l, h, -50, o, N * STEP).speech.map((r) => [Math.round(r.start / STEP), Math.round(r.end / STEP)]);
}
test("a clear word is found", () => assert.deepEqual(detect([[20, 40, 0.95, -30, 0.8]]), [[20, 40]]));
test("a very short word is kept", () => assert.deepEqual(detect([[20, 22, 0.7, -35, 0.7]]), [[20, 22]]));
test("a soft ending above the background is protected", () =>
  assert.deepEqual(detect([[20, 40, 0.95, -30, 0.8], [40, 46, 0.05, -42, 0.3]]), [[20, 46]]));
test("growing stops, so a loud fan next to a word is not kept forever", () => {
  const [[, end]] = detect([[20, 40, 0.95, -30, 0.8], [40, 100, 0.02, -40, 0.1]]);
  assert.ok(end <= 52);
});
test("an unsure voice-like hum is removed, and kept only by gentle", () => {
  const hum: [number, number, number, number, number][] = [[20, 30, 0.3, -40, 0.85]];
  assert.deepEqual(detect(hum, PRESETS.gentle), [[20, 30]]);
  assert.deepEqual(detect(hum), []);
  assert.deepEqual(detect([[20, 30, 0.53, -40, 0.85]]), []);
});
test("a thump without pitch is not speech", () => assert.deepEqual(detect([[20, 28, 0.22, -27, 0.45]]), []));
test("a breath at background level is not speech", () => assert.deepEqual(detect([[20, 40, 0.52, -50, 0.2]]), []));
test("sure but very quiet speech is kept", () => assert.deepEqual(detect([[20, 40, 0.9, -50, 0.3]]), [[20, 40]]));
