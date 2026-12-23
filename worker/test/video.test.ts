// Makes small test videos in a temporary folder and runs the whole tool on them.
// HDR tests need ffmpeg-full (FFMPEG_PATH); they are skipped otherwise.
import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { cutVideo, PRESETS } from "../src/cut.ts";
import { ffmpeg, probe } from "../src/ffmpeg.ts";
import { gradedVideo } from "../src/grade.ts";
import { joinAudio } from "../src/render.ts";

const envFile = path.join(import.meta.dirname, "../../.env.local");
try { process.loadEnvFile(envFile); } catch { /* optional */ }
const hasZscale = await ffmpeg(["-filters"]).then((r) => / zscale /.test(r.stdout.toString()));

let dir = "";
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), "reel-test-")); });
after(() => rm(dir, { recursive: true, force: true }));

const make = async (name: string, args: string[]) => {
  const f = path.join(dir, name);
  await ffmpeg([...args, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", f]);
  return f;
};
/** One output frame as RGB. */
async function frame(file: string, t: number) {
  const { stdout } = await ffmpeg(["-loglevel", "error", "-ss", String(t), "-i", file, "-frames:v", "1",
    "-vf", "scale=108:192:in_color_matrix=bt709", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"]);
  return (x: number, y: number) => [...stdout.subarray((y * 108 + x) * 3, (y * 108 + x) * 3 + 3)];
}
async function checkOutput(file: string, seconds: number) {
  const p = await probe(file);
  assert.deepEqual([p.width, p.height, p.codec, p.pixFmt, p.rotation, p.hdr], [1080, 1920, "h264", "yuv420p", 0, null]);
  assert.ok(Math.abs(p.fps - 30) < 0.01, `fps ${p.fps}`);
  assert.ok(Math.abs(p.duration - seconds) < 0.05, `duration ${p.duration}, wanted ${seconds}`);
}

test("joins have no click and keep the exact length", () => {
  const n = 48000 * 2, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) a[i * 2] = a[i * 2 + 1] = 0.5 * Math.sin(i * 2 * Math.PI * 100 / 48000);
  const out = joinAudio(a, [{ start: 0, end: 13 }, { start: 31, end: 60 }]);
  assert.equal(out.length, 42 * 1600 * 2);
  let jump = 0;
  for (let i = 2; i < out.length; i += 2) jump = Math.max(jump, Math.abs(out[i] - out[i - 2]));
  assert.ok(jump < 0.02, `jump ${jump}`);
});

describe("whole tool", { concurrency: 3 }, () => {
  test("the cut starts while the AI services still think, and is thrown away only when something else goes in the end", async () => {
    const f = await make("early.mp4", ["-f", "lavfi", "-i", "testsrc2=s=360x640:r=30:d=4", "-f", "lavfi", "-i", "anoisesrc=a=0.3:d=4:r=48000", "-c:a", "aac"]);
    // Everything counts as speech here, so somebody is asked for the words.
    const all = { ...PRESETS.normal, speechThreshold: 0, noiseLevel: -100, denoise: 0 }, words = (extraRemove: { start: number; end: number }[]) => ({ words: [{ text: "hello", start: 0.5, end: 3.5 }], text: "", language: "", languageProbability: null, costInr: 0, extraRemove }) as never;
    const out = path.join(dir, "early"), was = path.join(out, "cut.mp4"), left = async () => (await readdir(out)).sort();
    const run = async (first: { start: number; end: number }[], then: { start: number; end: number }[] | Error) => {
      const seen: string[] = [];
      const r = await cutVideo(f, path.join(out, "cut"), all, [], async (_a, _c, _s, _v, early) => { early(words(first)); await new Promise((ok) => setTimeout(ok, 300)); if (then instanceof Error) throw then; return words(then); },
        async (video) => { seen.push(path.basename(video)); return (await probe(video)).duration; });
      return { seen, long: r.after! };
    };
    const same = await run([{ start: 1, end: 2 }], [{ start: 1, end: 2 }]);
    assert.deepEqual(same.seen, ["cut-part.mp4"]); assert.ok(Math.abs(same.long - 3) < 0.1, `${same.long}`); await checkOutput(was, same.long);
    const more = await run([{ start: 1, end: 2 }], [{ start: 1, end: 3 }]);
    assert.ok(Math.abs(more.long - 2) < 0.1, `${more.long}`); await checkOutput(was, more.long);
    // A wrong key, for example: the older cut in this folder is still the same, and nothing is left behind.
    const before = await readFile(was);
    await assert.rejects(run([{ start: 0, end: 1 }], new Error("wrong key")), /wrong key/);
    assert.ok(before.equals(await readFile(was))); assert.deepEqual(await left(), ["cut.json", "cut.mp4"]);
  });

  test("picture and sound stay together across cuts", async () => {
    // A white flash and a beep at 1, 3, 5, 7 and 9 s. Cut 1.5-2.5 and 5.4-6.7 (snapped to frames).
    const on = [1, 3, 5, 7, 9].map((t) => `between(t,${t},${t + 0.0999})`).join("+");
    const f = await make("sync.mp4", ["-f", "lavfi", "-i", "color=black:s=360x640:r=30:d=10",
      "-f", "lavfi", "-i", `aevalsrc='0.4*sin(2*PI*1000*t)*(${on})':s=48000:d=10`,
      "-vf", `drawbox=c=white:t=fill:enable='${on}'`, "-c:a", "aac"]);
    const { output, report } = await cutVideo(f, path.join(dir, "sync-out"), PRESETS.normal,
      [{ start: 1.5, end: 2.5 }, { start: 5.4, end: 6.7 }]);
    assert.equal(report.removed.length, 2);
    await checkOutput(output, 7.7);
    const v = (await ffmpeg(["-loglevel", "error", "-i", output, "-vf", "scale=1:1:flags=area", "-pix_fmt", "gray",
      "-f", "rawvideo", "-"])).stdout;
    const raw = (await ffmpeg(["-loglevel", "error", "-i", output, "-ac", "1", "-ar", "48000", "-f", "f32le", "-"])).stdout;
    const s = new Float32Array(raw.buffer, raw.byteOffset, raw.length >> 2);
    const flashes: number[] = [], beeps: number[] = [];
    for (let i = 1; i < v.length; i++) if (v[i] > 120 && v[i - 1] <= 120) flashes.push(i / 30);
    let last = -1e9;
    s.forEach((x, i) => { if (Math.abs(x) > 0.05) { if (i - last > 4800) beeps.push(i / 48000); last = i; } });
    const want = [1, 2, 4, 4.7, 6.7];
    assert.equal(flashes.length, 5); assert.equal(beeps.length, 5);
    want.forEach((t, i) => {
      assert.ok(Math.abs(flashes[i] - t) < 0.034, `flash ${flashes[i]} wanted ${t}`);
      assert.ok(Math.abs(beeps[i] - flashes[i]) < 0.02, `beep ${beeps[i]} flash ${flashes[i]}`);
    });
  });

  test("landscape: whole picture in the middle, blurred background", async () => {
    const f = await make("land.mp4", ["-f", "lavfi", "-i", "color=red:s=640x360:r=25:d=2",
      "-f", "lavfi", "-i", "anoisesrc=a=0.01:d=2", "-c:a", "aac"]);
    const { output, report } = await cutVideo(f, path.join(dir, "land-out"), PRESETS.normal);
    await checkOutput(output, 2);
    assert.equal(report.picture.layout, "landscape over blur");
    const px = await frame(output, 1);
    assert.ok(px(54, 96)[0] > 235, `middle ${px(54, 96)}`);
    assert.ok(px(54, 10)[0] < 235 && px(54, 10)[0] > 150, `background ${px(54, 10)}`);
  });

  test("phone rotation flag is applied, and a file without sound works", async () => {
    // Stored sideways: left half blue, right half yellow, flag says turn it.
    const flat = await make("flat.mp4", ["-f", "lavfi", "-i", "color=blue:s=640x360:r=30:d=2",
      "-vf", "drawbox=x=320:w=320:c=yellow:t=fill"]);
    for (const [deg, top] of [[90, "yellow"], [-90, "blue"]] as const) {
      const f = path.join(dir, `rot${deg}.mp4`);
      await ffmpeg(["-display_rotation", String(deg), "-i", flat, "-c", "copy", f]);
      assert.equal((await probe(f)).rotation, deg);
      const { output } = await cutVideo(f, path.join(dir, `rot${deg}-out`), PRESETS.normal);
      await checkOutput(output, 2);
      const px = await frame(output, 1);
      const isYellow = (p: number[]) => p[0] > 200 && p[1] > 200 && p[2] < 80;
      assert.equal(isYellow(px(54, 20)), top === "yellow", `top ${px(54, 20)}`);
      assert.equal(isYellow(px(54, 170)), top !== "yellow", `bottom ${px(54, 170)}`);
    }
  });

  test("uneven frame rate becomes a steady 30 with the right length", async () => {
    const f = await make("vfr.mp4", ["-f", "lavfi", "-i", "testsrc=s=360x640:r=60:d=3",
      "-vf", "select='if(lt(t,1),1,not(mod(n,3)))'", "-fps_mode", "vfr"]);
    const { output } = await cutVideo(f, path.join(dir, "vfr-out"), PRESETS.normal);
    await checkOutput(output, 3);
  });

  for (const kind of ["arib-std-b67", "smpte2084"] as const) {
    test(`HDR (${kind}) greys and skin keep natural brightness`, { skip: !hasZscale }, async () => {
      // Known colours, turned into 10-bit HEVC HDR with plain white at the standard 203 level.
      const f = path.join(dir, `${kind}.mov`);
      await ffmpeg(["-f", "lavfi", "-i", "color=0x808080:s=360x640:r=30:d=1",
        "-vf", "drawbox=y=0:h=200:c=0xC68642:t=fill,drawbox=y=440:h=200:c=0xE6E6E6:t=fill,format=yuv444p,setparams=colorspace=smpte170m:color_primaries=bt709:color_trc=bt709:range=tv," +
          `zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt2020:t=${kind}:m=bt2020nc:r=tv:npl=203,format=yuv420p10le`,
        "-c:v", "libx265", "-preset", "ultrafast", "-x265-params", "log-level=error", "-tag:v", "hvc1",
        "-color_primaries", "bt2020", "-color_trc", kind, "-colorspace", "bt2020nc", f]);
      const p = await probe(f);
      assert.equal(p.hdr, kind === "smpte2084" ? "PQ" : "HLG");
      const { output } = await cutVideo(f, path.join(dir, `${kind}-out`), PRESETS.normal);
      await checkOutput(output, 1);
      const px = await frame(output, 0.5);
      const got = { skin: px(54, 20), grey: px(54, 96), light: px(54, 180) };
      const close = (a: number[], b: number[], tol: number) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
      assert.ok(close(got.grey, [128, 128, 128], 12) && close(got.skin, [198, 134, 66], 18) && close(got.light, [230, 230, 230], 25), JSON.stringify(got));
    });
  }

  test("the colour-corrected video is made again only when the cut or the colours change", async () => {
    const reel = path.join(dir, "reel"), cut = path.join(reel, "cut.mp4"), out = path.join(dir, "graded-out.mp4");
    const g = { on: true, exposure: 1.1, contrast: 1.04, warmth: 0, saturation: 1.03 };
    const kept = async () => (await readdir(reel)).filter((f) => f.includes("graded-"));
    await mkdir(reel); await writeFile(path.join(reel, "graded-notes.mp4"), "the owner's own file");
    await copyFile(await make("g1.mp4", ["-f", "lavfi", "-i", "color=gray:s=360x640:r=30:d=1"]), cut);
    const again = async (grade = g) => (await gradedVideo(cut, grade, out)).again;
    assert.equal(await again(), false);
    const first = await kept(), bright = (await frame(out, 0.5))(54, 96)[0];
    assert.ok(bright > 135, `brightness ${bright}`);
    assert.equal(await again(), true); assert.deepEqual(await kept(), first);
    assert.equal(await again({ ...g, exposure: 0.92 }), false);
    assert.ok((await frame(out, 0.5))(54, 96)[0] < bright); assert.equal((await kept()).length, 2);
    await copyFile(await make("g2.mp4", ["-f", "lavfi", "-i", "color=white:s=360x640:r=30:d=1"]), cut);
    assert.equal(await again(), false);
    assert.equal((await kept()).length, 2); assert.ok((await kept()).includes("graded-notes.mp4"));
  });

  test("a file that is not a video gives an error", async () => {
    const f = path.join(dir, "tone.m4a");
    await ffmpeg(["-f", "lavfi", "-i", "sine=d=1", f]);
    await assert.rejects(cutVideo(f, path.join(dir, "x"), PRESETS.normal), /no video/);
  });
});
