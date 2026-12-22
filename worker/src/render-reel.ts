import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Brand, Edit } from "../../shared/plan.ts";
import type { NewArrivalProps } from "../remotion/new-arrival.tsx";
import { prepareLogo } from "./assets.ts";
import { hash } from "./cache.ts";
import { cutOut } from "./cutout.ts";
import { ffmpeg, FINISHED, FPS, probe } from "./ffmpeg.ts";
import { beforeAfter, gradedVideo } from "./grade.ts";
import type { SpokenWord } from "./language.ts";
import { CAPTION, END_AT, END_SECONDS, face, facePath, freeZone, LOGO, pathAt, SAFE, SWEEP, touches, videoPlace, W, zoomAt, type Box } from "./layout.ts";
import { mixSound } from "./music.ts";
import { makePages, type Page } from "../../shared/pages.ts";
import { joinPieces, KEYFRAMES, PIECE, pieceCount } from "./pieces.ts";
import type { Listener } from "./plain.ts";
import { cuesFor, effectTrack } from "./sfx.ts";
import type { State } from "./reel.ts";
import { fitPlan, makeTimeline, type Timeline } from "./timeline.ts";
import type { Word } from "./transcript.ts";

const REMOTION = path.join(import.meta.dirname, "../remotion"), ENTRY = path.join(REMOTION, "index.tsx");
const DEFAULT_COLOR = "#7A1F3D";

/** White or black text, whichever is easier to read on the colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.36 ? "#111111" : "#ffffff";
}

/** Faces as they appear on the finished picture, outside the product scenes (there the speaker has their own window). */
function facesOnScreen(faces: State["faces"], t: Timeline, joins: number[]) {
  const route = facePath(faces, joins);
  return faces.filter((f) => !t.showcases.some((c) => f.t > c.start - 0.05 && f.t < c.end + 0.05)).map((f) => {
    const v = videoPlace(pathAt(route, f.t, joins), 0, zoomAt(t.zooms, f.t)), b = face(f);
    return { t: f.t, box: { x: b.x * v.scale + v.x, y: b.y * v.scale + v.y, w: b.w * v.scale, h: b.h * v.scale } };
  });
}
/** 1.0, 1.2, 1.4, 5 becomes "1.0-1.4, 5.0". */
function spans(times: number[]): string {
  const out: number[][] = [];
  for (const t of times) { const l = out.at(-1); if (l && t - l[1] < 0.4) l[1] = t; else out.push([t, t]); }
  return out.map(([a, b]) => a === b ? a.toFixed(1) : `${a.toFixed(1)}-${b.toFixed(1)}`).join(", ");
}
/** The logo goes to the top corner where it touches the face least. */
export function logoCorner(heads: { box: Box }[]): "left" | "right" {
  const hits = (x: number) => heads.filter((h) => touches(h.box, { x, y: SAFE.top, ...LOGO })).length;
  return hits(SAFE.left) < hits(W - SAFE.left - LOGO.w) ? "left" : "right";
}
/** Moments (in seconds) when something touches the face. */
export function coveredMoments(heads: { t: number; box: Box }[], t: Timeline, pages: Page[], zones: NewArrivalProps["zones"], corner: "left" | "right" | null) {
  const out = { captions: [] as number[], graphics: [] as number[], logo: [] as number[] }, inside = (f: number, r: { start: number; end: number }) => f >= r.start && f < r.end;
  const graphics = [...(t.hook ? [{ start: 0, end: t.hook.end, box: zones.hook }] : []), ...t.strips.map((r, i) => ({ ...r, box: zones.strips[i] })), ...t.heroes.map((r, i) => ({ ...r, box: zones.heroes[i] }))];
  for (const f of heads) {
    if (pages.some((p) => inside(f.t, p)) && touches(f.box, { x: CAPTION.left, y: CAPTION.top + 8, w: W - CAPTION.left - CAPTION.right, h: CAPTION.bottom - CAPTION.top })) out.captions.push(f.t);
    if (graphics.some((g) => inside(f.t, g) && touches(f.box, g.box))) out.graphics.push(f.t);
    if (corner && f.t > (t.hook?.end ?? 0) && touches(f.box, { x: corner === "left" ? SAFE.left : W - SAFE.left - LOGO.w, y: SAFE.top, ...LOGO })) out.logo.push(f.t);
  }
  return out;
}

/** Lines of captions; words shown large elsewhere are left out, and a line never runs across them. */
export function captionPages(words: State["words"], heroes: Timeline["heroes"]): Page[] {
  const large = (n: number) => heroes.some((h) => n >= h.from && n <= h.to), groups: State["words"][] = [[]];
  words.forEach((w, i) => { if (large(i + 1)) { if (groups.at(-1)!.length) groups.push([]); } else if (w.text) groups.at(-1)!.push(w); });
  return groups.flatMap((g) => makePages(g)).map((p) => {
    const next = heroes.find((h) => h.start > p.start && h.start < p.end);
    return next ? { ...p, end: next.start } : p;
  });
}

/** The moments worth looking at before the whole video is drawn. */
export function keyMoments(t: Timeline, pages: Page[], seconds: number): { name: string; t: number }[] {
  const out = [{ name: "start", t: 0 }];
  if (t.hook) out.push({ name: "hook-in", t: 0.3 }, { name: "hook", t: 1.2 });
  for (const [i, c] of t.showcases.entries()) out.push({ name: `showcase${i + 1}-in`, t: c.start + 0.2 }, { name: `showcase${i + 1}-price`, t: Math.min(c.offer - 0.03, c.price + 0.4) },
    { name: `showcase${i + 1}-offer`, t: c.offer + 0.6 }, { name: `showcase${i + 1}-out`, t: c.end - 0.12 });
  for (const [i, c] of t.strips.entries()) out.push({ name: `strip${i + 1}`, t: c.start + 1.2 });
  for (const [i, c] of t.heroes.entries()) out.push({ name: `hero${i + 1}`, t: c.end - 0.5 });
  for (const [i, z] of t.zooms.entries()) out.push({ name: `zoom${i + 1}`, t: z.end - 0.1 });
  const busy = [...t.showcases, ...t.strips, ...t.heroes, ...(t.hook ? [{ start: 0, end: t.hook.end }] : [])];
  const calm = pages.filter((p) => !busy.some((b) => p.start < b.end && b.start < p.end));
  for (const k of [0, 0.35, 0.7]) { const p = calm[Math.floor(k * calm.length)]; if (p) out.push({ name: "caption", t: (p.words.at(-1)!.start + p.end) / 2 }); }
  out.push({ name: "sweep", t: seconds + SWEEP * 0.5 }, { name: "end-in", t: seconds + END_AT.price + 0.1 }, { name: "end-offer", t: seconds + END_AT.offer + 0.3 }, { name: "end", t: seconds + 2.6 });
  return out.sort((a, b) => a.t - b.t);
}

/** Everything that decides how a picture looks, apart from the reel's own data: the drawing code and its settings. */
async function drawingCode(): Promise<string> {
  const files = (await readdir(REMOTION, { recursive: true })).filter((f) => /\.tsx?$/.test(f)).sort().map((f) => path.join(REMOTION, f));
  // package.json holds the exact versions of Remotion and the fonts.
  const all = [...files, path.join(import.meta.dirname, "layout.ts"), path.join(import.meta.dirname, "../package.json")];
  return hash(...await Promise.all(all.map((f) => readFile(f))), JSON.stringify([FINISHED, KEYFRAMES]));
}
/** After this many seconds a graphic that came in stands completely still. */
const SETTLED = 4;
/**
 * What is to be seen from picture `first` to `last`. A piece is only drawn again when this changes,
 * so whatever has an influence on these pictures must be in here. `files`: a code for the content of each picture and video file.
 */
export function seenIn(p: NewArrivalProps, files: Record<string, string>, first: number, last: number) {
  const { hook, showcases, strips, heroes, zooms } = p.timeline, from = first / FPS - 0.05, to = last / FPS + 0.05, hookEnd = hook?.end ?? 0;
  const on = (r: { start: number; end: number }) => r.start <= to && r.end >= from;
  const word = (w: Word) => [w.text, w.start, w.end, !!w.strong], art = <T extends { file: string }>(a: T) => ({ ...a, file: files[a.file] });
  const deal = [p.brand.price, p.brand.offer], scenes = showcases.filter(on), end = last >= p.speechFrames;
  return { first, last, speechFrames: p.speechFrames, video: files[p.video], path: p.path, joins: p.joins, color: p.color, ink: p.ink,
    zooms: zooms.filter((z) => on({ start: z.start, end: z.end + 0.4 })),
    captions: p.pages.filter(on).map((g) => [g.start, g.end, g.words.map(word)]),
    hook: hook && from <= hookEnd ? [hook, p.zones.hook] : null,
    logo: p.logo && [art(p.logo.tile), p.logo.corner, from < hookEnd + SETTLED ? hookEnd : "still", scenes.length ? art(p.logo.clean) : null],
    scenes: scenes.map((c) => [c, art(p.photos[c.photo - 1]), deal]),
    strips: strips.flatMap((c, i) => on(c) ? [[c, p.zones.strips[i], deal]] : []),
    heroes: heroes.flatMap((c, i) => on(c) ? [[c.start, c.end, c.icon, c.words.map(word), p.zones.heroes[i]]] : []),
    endCard: end ? [p.brand, p.callToAction, p.logo && art(p.logo.clean), p.photos[0] ? art(p.photos[0]) : null] : null };
}

/** `fit`: leave out what no longer fits after a correction, instead of stopping. The web app wants a reel, not a riddle. */
export async function renderReel(o: { root: string; dir: string; state: State; edit: Edit; words: SpokenWord[]; brand: Brand; stills?: boolean; fit?: boolean; listener?: Listener }) {
  const { state: s, edit, dir } = o, seconds = s.frames / FPS, total = s.frames + Math.round(END_SECONDS * FPS);
  const strong = new Set(edit.plan.highlightWords);
  const words = o.words.map((w, i) => ({ ...w, strong: strong.has(i + 1) }));
  const scene = { words, photos: s.photos.length, brand: o.brand, seconds, productVisible: s.productVisible, joins: s.joins };
  const fitted = o.fit ? fitPlan(edit.plan, scene) : null, { timeline, problems } = fitted ?? makeTimeline(edit.plan, scene);
  if (problems.length) throw new Error(`The edit plan cannot be drawn:\n- ${problems.join("\n- ")}`);
  const notes: string[] = [], note = (text: string) => { notes.push(text); console.log(text); };
  if (fitted?.leftOut.length) note(`Left out, because there was no room for it after your change: ${fitted.leftOut.join(", ")}.`);
  const pages = captionPages(words, timeline.heroes), route = facePath(s.faces, s.joins);
  // Never smaller than can be read, even when the face leaves little room.
  const zone = (from: number, to: number): Box => {
    const z = freeZone(s.faces, route, s.joins, timeline.zooms, from, to), bottom = z.y + z.h, h = Math.max(150, z.h);
    return z.y > SAFE.top ? { ...z, y: bottom - h, h } : { ...z, h };
  };
  const zones = { hook: zone(0, timeline.hook?.end ?? 0), strips: timeline.strips.map((r) => zone(r.start, r.end)), heroes: timeline.heroes.map((r) => zone(r.start, r.end)) };
  const heads = facesOnScreen(s.faces, timeline, s.joins), corner = logoCorner(heads.filter((f) => f.t > (timeline.hook?.end ?? 0)));

  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-render-"));
  try {
    const pub = path.join(tmp, "public"), cut = path.join(dir, "cut.mp4"), graded = path.join(pub, "graded.mp4");
    await mkdir(pub);
    const logo = s.logo && existsSync(path.join(o.root, s.logo)) ? await prepareLogo(path.join(o.root, s.logo), path.join(pub, "logo.png")) : null;
    const logoCut = logo && await cutOut(path.join(o.root, s.logo!), path.join(pub, "logo-cut.png"), path.join(tmp, "logo.raw"));
    const photos: NewArrivalProps["photos"] = [];
    for (const [i, p] of s.photos.entries()) {
      const input = path.join(o.root, p), c = await cutOut(input, path.join(pub, `cut${i + 1}.png`), path.join(tmp, "photo.raw"));
      if (c) { photos.push({ file: `cut${i + 1}.png`, ...c, cutout: true }); continue; }
      const file = `photo${i + 1}${path.extname(p).toLowerCase()}`, { width, height } = await probe(input);
      await copyFile(input, path.join(pub, file)); photos.push({ file, width, height, cutout: false });
      note(`Product photo ${o.fit ? i + 1 : path.basename(p)}: the background could not be removed cleanly, so it is shown on a card.`);
    }
    const compare = path.join(dir, "before-after.jpg"), picks = [0.12, 0.45, 0.8].map((k) => k * seconds);
    // The old picture shows other colours, so it goes, and the full render makes a new one.
    const look = await gradedVideo(cut, edit.grade, graded);
    if (!look.again) await rm(compare, { force: true });
    const color = logo?.background ?? DEFAULT_COLOR;
    const tile = logo && { file: "logo.png", width: logo.width, height: logo.height, tile: logo.background !== null };
    const inputProps: NewArrivalProps = { video: "graded.mp4", speechFrames: s.frames, frames: total, pages, timeline, path: route, joins: s.joins, brand: o.brand,
      callToAction: edit.plan.callToAction, color, ink: inkOn(color), photos, zones,
      logo: tile && { tile, clean: logoCut ? { file: "logo-cut.png", ...logoCut, tile: false } : tile, corner } };

    const c = coveredMoments(heads, timeline, pages, zones, tile && corner);
    for (const [k, v] of Object.entries(c)) if (v.length) note(`The ${k} may touch the face at ${spans(v)} s.`);

    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: pub, outDir: path.join(tmp, "bundle") });
    const browser = await openBrowser("chrome");
    try {
      const composition = await selectComposition({ serveUrl, id: "NewArrival", inputProps, puppeteerInstance: browser });
      if (o.stills) {
        const out = path.join(dir, "stills"), moments = keyMoments(timeline, pages, seconds);
        await rm(out, { recursive: true, force: true }); await mkdir(out);
        const draw = async (m: { name: string; t: number }) => renderStill({ serveUrl, composition, inputProps, puppeteerInstance: browser, imageFormat: "jpeg", jpegQuality: 90,
          frame: Math.min(total - 1, Math.max(0, Math.round(m.t * FPS))), output: path.join(out, `${m.t.toFixed(2).padStart(5, "0")}-${m.name}.jpg`) });
        for (let i = 0; i < moments.length; i += 4) await Promise.all(moments.slice(i, i + 4).map(draw));
        console.log(`Pictures of ${moments.length} key moments: ${path.relative(process.cwd(), out)}`);
        return { output: out, timeline, notes };
      }

      const silent = path.join(tmp, "silent.mp4"), sound = path.join(tmp, "sound.m4a"), fx = path.join(tmp, "effects.raw");
      const track = edit.music.file && path.join(o.root, edit.music.file);
      const music = edit.music.on && track && existsSync(track) ? { ...edit.music, file: track } : null;
      if (edit.music.on && track && !music) note("The music file was not found, so this reel has no music.");
      const cues = cuesFor(timeline, seconds, { price: !!o.brand.price, offer: !!o.brand.offer });
      if (edit.effects.on) await writeFile(fx, new Uint8Array(effectTrack(cues, total / FPS).buffer));
      const files: Record<string, string> = { "graded.mp4": look.name };
      for (const f of await readdir(pub)) if (f !== "graded.mp4") files[f] = hash(await readFile(path.join(pub, f)));
      const code = await drawingCode();
      const names = Array.from({ length: pieceCount(total) }, (_, i) => hash(code, JSON.stringify(seenIn(inputProps, files, i * PIECE, Math.min(total, (i + 1) * PIECE) - 1))));
      const [drawn] = await Promise.all([
        joinPieces({ dir: path.join(dir, "pieces"), names, frames: total, output: silent, progress: (part) => o.listener?.step?.("drawing", part),
          draw: (first, last, output, done) => renderMedia({ serveUrl, composition, inputProps, ...FINISHED, puppeteerInstance: browser, frameRange: [first, last], outputLocation: output,
            onProgress: (p) => done(p.renderedFrames), ffmpegOverride: ({ args }) => args.includes("libx264") ? [...args.slice(0, -1), ...KEYFRAMES, args.at(-1)!] : args }) }),
        existsSync(compare) ? null : beforeAfter(cut, graded, picks, compare),
        mixSound({ voice: cut, speechEnd: seconds, total: total / FPS, music, effects: edit.effects.on ? { file: fx, volume: edit.effects.volume } : null, output: sound })]);
      const output = path.join(dir, "reel.mp4");
      await ffmpeg(["-i", silent, "-i", sound, "-map", "0:v", "-map", "1:a", "-c", "copy", "-movflags", "+faststart", output]);
      console.log(`Video:  ${path.relative(process.cwd(), output)} (${(total / FPS).toFixed(1)} s, ${drawn === total ? "all" : `${Math.round(drawn / total * 100)}% of the`} pictures drawn${drawn === total ? "" : ", the rest was still good"})\nMusic:  ${music ? path.basename(track) : "none"}`);
      if (music) console.log(`        Its licence note is next to the track. If it asks for credit, put the credit in the caption.`);
      return { output, timeline, notes };
    } finally { await browser.close({ silent: true }); }
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
