import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { quietSample, reduceNoise } from "../src/denoise.ts";

test("noise goes down, the voice stays, and nothing moves in time", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "reel-noise-"));
  try {
    const n = 48000 * 4, a = new Float32Array(n * 2);
    let seed = 1, room = 0;
    for (let i = 0; i < n; i++) {
      seed = (seed * 16807) % 2147483647;
      const tone = i >= 96000 && i < 144000 ? 0.2 * Math.sin(i * 2 * Math.PI * 440 / 48000) : 0;
      // Room noise is mostly low sound (fans, traffic), so smooth the random numbers.
      room = 0.95 * room + 0.01 * (seed / 1073741823 - 1);
      a[i * 2] = a[i * 2 + 1] = tone + room;
    }
    const speech = [{ start: 2, end: 3 }];
    const { audio, sample } = await reduceNoise(a, speech, 9, dir);
    assert.ok(sample && (sample.end <= 2 || sample.start >= 3));
    assert.equal(audio.length, a.length);
    const db = (x: Float32Array, s: number, e: number) => {
      let t = 0; for (let i = Math.round(s * 48000); i < e * 48000; i++) t += x[i * 2] ** 2; return 10 * Math.log10(t / ((e - s) * 48000));
    };
    assert.ok(db(a, 0.5, 1.5) - db(audio, 0.5, 1.5) > 7, "noise");
    assert.ok(Math.abs(db(a, 2.2, 2.8) - db(audio, 2.2, 2.8)) < 1.5, "voice");
    // Start of the tone, found the same way in both.
    const start = (x: Float32Array) => { for (let i = 90000; i < n; i++) if (Math.abs(x[i * 2]) > 0.1) return i; return -1; };
    assert.ok(Math.abs(start(audio) - start(a)) < 100, `moved ${start(audio) - start(a)} samples`);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
test("without any quiet moment the sound is left alone", () =>
  assert.equal(quietSample(new Float32Array(96000).fill(0.1), [{ start: 0, end: 1 }]), null));
