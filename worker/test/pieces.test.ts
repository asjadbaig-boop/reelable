// The finished video is joined from pieces. A generated video stands in for the drawing.
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ffmpeg } from "../src/ffmpeg.ts";
import { joinPieces, KEYFRAMES, PIECE, pieceCount, runs } from "../src/pieces.ts";

try { process.loadEnvFile(path.join(import.meta.dirname, "../../.env.local")); } catch { /* optional */ }

test("neighbours are drawn in one go, also across one good piece", () => {
  assert.deepEqual(runs([0, 1, 2, 4, 9]), [{ from: 0, to: 4 }, { from: 9, to: 9 }]); assert.deepEqual(runs([]), []);
});
test("joined pieces are the same video, and a change replaces only its own piece", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "pieces-test-")), frames = 200, count = pieceCount(frames);
  try {
    /** Number and content of every picture. */
    const pictures = async (f: string) => (await ffmpeg(["-i", f, "-map", "0:v", "-f", "framemd5", "-"])).stdout.toString().split("\n").filter((l) => /^\d/.test(l)).map((l) => l.split(",").map((x) => x.trim()));
    const draw = (hue: number) => async (first: number, last: number, out: string, done: (n: number) => void) => {
      await ffmpeg(["-f", "lavfi", "-i", `testsrc2=s=180x320:r=30:d=${frames / 30},hue=h=${hue},noise=alls=20:allf=t`, "-vf", `trim=start_frame=${first}:end_frame=${last + 1},setpts=PTS-STARTPTS`,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p", ...KEYFRAMES, out]);
      done(last - first + 1);
    };
    const names = Array.from({ length: count }, (_, i) => `a${i}`), dir = path.join(tmp, "p"), file = (n: string) => path.join(tmp, n), parts: number[] = [];
    assert.equal(await joinPieces({ dir, names, frames, output: file("one.mp4"), draw: draw(0), progress: (p) => parts.push(p) }), frames);
    await draw(0)(0, frames - 1, file("plain.mp4"), () => {});
    const one = await pictures(file("one.mp4")), plain = await pictures(file("plain.mp4"));
    assert.equal(one.length, frames); assert.deepEqual(one.map((x) => x[5]), plain.map((x) => x[5])); assert.deepEqual(parts, [1]);
    const step = Number(one[1][2]); assert.ok(one.every((x, i) => Number(x[2]) === i * step), "the pictures must follow each other evenly");

    const changed = names.with(1, "b1");
    assert.equal(await joinPieces({ dir, names: changed, frames, output: file("two.mp4"), draw: draw(90) }), PIECE);
    const two = await pictures(file("two.mp4"));
    assert.deepEqual(two.flatMap((x, i) => x[5] === one[i][5] ? [] : [i]), Array.from({ length: PIECE }, (_, i) => PIECE + i));
    assert.deepEqual((await readdir(dir)).sort(), changed.map((n) => `${n}.mp4`).sort());
    assert.equal(await joinPieces({ dir, names: changed, frames, output: file("three.mp4"), draw: () => { throw new Error("nothing to draw"); } }), 0);
  } finally { await rm(tmp, { recursive: true, force: true }); }
});
