import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Brand, Edit } from "../../shared/plan.ts";
import type { NewArrivalProps } from "../remotion/new-arrival.tsx";
import { prepareLogo } from "./assets.ts";
import { ffmpeg, FPS } from "./ffmpeg.ts";
import { applyGrade, beforeAfter } from "./grade.ts";
import type { SpokenWord } from "./language.ts";
import { END_SECONDS, facePath, head, touches, pathAt, SAFE, videoPlace, CAPTION, LOGO, W } from "./layout.ts";
import { mixSound } from "./music.ts";
import { makePages } from "./pages.ts";
import type { State } from "./reel.ts";
import { makeTimeline, type Timeline } from "./timeline.ts";

const ENTRY = path.join(import.meta.dirname, "../remotion/index.tsx");
const DEFAULT_COLOR = "#7A1F3D";

/** White or black text, whichever is easier to read on the colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "#111111" : "#ffffff";
}

/** Moments (in seconds) when a caption, the hook or the logo touches the head. */
export function coveredMoments(faces: State["faces"], t: Timeline, pages: { start: number; end: number }[], hookBottom: number, hasLogo: boolean, joins: number[]) {
  const route = facePath(faces, joins), out = { captions: [] as number[], hook: [] as number[], logo: [] as number[] };
  for (const f of faces) {
    if (t.cards.some((c) => f.t > c.start && f.t < c.end)) continue; // the speaker has their own window then
    const v = videoPlace(pathAt(route, f.t, joins), 0, 1), b = head(f), h = { x: b.x, y: b.y + v.y, w: b.w, h: b.h };
    if (pages.some((p) => f.t >= p.start && f.t < p.end) && touches(h, { x: CAPTION.left, y: CAPTION.top + 12, w: W - CAPTION.left - CAPTION.right, h: CAPTION.bottom - CAPTION.top })) out.captions.push(f.t);
    if (t.hook && f.t < t.hook.end) { if (h.y + 0.12 * h.h < hookBottom - 40) out.hook.push(f.t); }
    else if (hasLogo && touches(h, LOGO)) out.logo.push(f.t);
  }
  return out;
}

export async function renderReel(o: { root: string; dir: string; state: State; edit: Edit; words: SpokenWord[]; brand: Brand }) {
  const { state: s, edit, dir } = o, seconds = s.frames / FPS, total = s.frames + Math.round(END_SECONDS * FPS);
  const strong = new Set(edit.plan.highlightWords);
  const words = o.words.map((w, i) => ({ ...w, strong: strong.has(i + 1) }));
  const { timeline, problems } = makeTimeline(edit.plan, { words, photos: s.photos.length, brand: o.brand, seconds, productVisible: s.productVisible, joins: s.joins });
  if (problems.length) throw new Error(`The edit plan cannot be drawn:\n- ${problems.join("\n- ")}`);
  const pages = makePages(words.filter((w) => w.text));
  const route = facePath(s.faces, s.joins);
  const heads = s.faces.filter((f) => f.t <= (timeline.hook?.end ?? 0)).map((f) => head(f).y - pathAt(route, f.t, s.joins).shift);
  const hookBottom = Math.round(Math.min(760, Math.max(SAFE.top + 190, Math.min(760, ...heads))));

  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-render-"));
  try {
    const pub = path.join(tmp, "public"), cut = path.join(dir, "cut.mp4"), graded = path.join(pub, "graded.mp4");
    await mkdir(pub);
    const logo = s.logo && existsSync(path.join(o.root, s.logo)) ? await prepareLogo(path.join(o.root, s.logo), path.join(pub, "logo.png")) : null;
    const photos = await Promise.all(s.photos.map(async (p, i) => { const name = `photo${i + 1}${path.extname(p).toLowerCase()}`; await copyFile(path.join(o.root, p), path.join(pub, name)); return name; }));
    await applyGrade(cut, graded, edit.grade);
    const picks = [0.12, 0.45, 0.8].map((k) => k * seconds);
    const color = logo?.background ?? DEFAULT_COLOR;
    const inputProps: NewArrivalProps = { video: "graded.mp4", speechFrames: s.frames, frames: total, pages, timeline, path: route, joins: s.joins, brand: o.brand,
      callToAction: edit.plan.callToAction, color, ink: inkOn(color), accent: "#FFD60A", photos, hookBottom,
      logo: logo && { file: "logo.png", width: logo.width, height: logo.height, tile: logo.background !== null } };

    const silent = path.join(tmp, "silent.mp4"), sound = path.join(tmp, "sound.m4a");
    const track = edit.music.file && path.join(o.root, edit.music.file);
    const music = edit.music.on && track && existsSync(track) ? { ...edit.music, file: track } : null;
    const draw = async () => {
      const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: pub, outDir: path.join(tmp, "bundle") });
      const composition = await selectComposition({ serveUrl, id: "NewArrival", inputProps });
      await renderMedia({ serveUrl, composition, inputProps, codec: "h264", crf: 18, muted: true, pixelFormat: "yuv420p", colorSpace: "bt709", outputLocation: silent });
    };
    await Promise.all([draw(), beforeAfter(cut, graded, picks, path.join(dir, "before-after.jpg")),
      mixSound({ voice: cut, speechEnd: seconds, total: total / FPS, music, output: sound })]);
    const output = path.join(dir, "reel.mp4");
    await ffmpeg(["-i", silent, "-i", sound, "-map", "0:v", "-map", "1:a", "-c", "copy", "-movflags", "+faststart", output]);

    const c = coveredMoments(s.faces, timeline, pages, hookBottom, !!logo, s.joins);
    for (const [k, v] of Object.entries(c)) if (v.length) console.log(`Look at ${k}: may touch the head at ${v.map((t) => t.toFixed(1)).join(", ")} s`);
    console.log(`Video:  ${path.relative(process.cwd(), output)} (${(total / FPS).toFixed(1)} s)\nMusic:  ${music ? path.basename(track) : "none"}`);
    if (music) console.log(`        Its licence note is next to the track. If it asks for credit, put the credit in the caption.`);
    return { output, timeline, hookBottom };
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
