import { bundle } from "@remotion/bundler";
import { openBrowser, renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Brand, Edit, Plan } from "../../shared/plan.ts";
import type { Template } from "../../shared/reels.ts";
import type { ReelProps } from "../remotion/props.ts";
import { themeOf } from "../remotion/theme.ts";
import { prepareLogo, readsOn } from "./assets.ts";
import { hash } from "./cache.ts";
import type { SpokenWord } from "./captions.ts";
import { inkOn } from "./colors.ts";
import { cutOut } from "./cutout.ts";
import { ffmpeg, FINISHED, FPS, probe } from "./ffmpeg.ts";
import { beforeAfter, gradedVideo } from "./grade.ts";
import type { FacePoint } from "./face.ts";
import { CAPTION, faceOnScreen, facePath, LOGO, logoPlace, SAFE, touches, videoAt, W, type Box } from "./layout.ts";
import { mixSound } from "./music.ts";
import { makePages, type Page } from "../../shared/pages.ts";
import { joinPieces, KEYFRAMES, PIECE, pieceCount } from "./pieces.ts";
import type { Listener } from "./plain.ts";
import { cuesFor, effectTrack } from "./sfx.ts";
import type { State } from "./reel.ts";
import { fitPlan, makeTimeline, type Timeline } from "./timeline.ts";
import type { Word } from "./transcript.ts";
import { END, PACE, stage, type Staging } from "./views.ts";

const REMOTION = path.join(import.meta.dirname, "../remotion"), ENTRY = path.join(REMOTION, "index.tsx");
const DEFAULT_COLOR = "#7A1F3D";
/** The names of the templates in worker/remotion/index.tsx. */
const DRAWN: Record<Template, string> = { new_arrival: "NewArrival", offer: "Offer", shop_intro: "ShopIntro" };

type Shown = Pick<ReelProps, "views" | "path" | "joins" | "zooms">;
/** Faces as they appear on the finished picture, wherever the video stands at that moment. */
const facesOnScreen = (faces: FacePoint[], p: Shown): { t: number; box: Box }[] =>
  faces.flatMap((f) => { const v = videoAt(p, f.t), box = v && faceOnScreen(f, v); return box && box.w > 0 && box.h > 0 ? [{ t: f.t, box }] : []; });
/** 1.0, 1.2, 1.4, 5 becomes "1.0-1.4, 5.0". */
function spans(times: number[]): string {
  const out: number[][] = [];
  for (const t of times) { const l = out.at(-1); if (l && t - l[1] < 0.4) l[1] = t; else out.push([t, t]); }
  return out.map(([a, b]) => a === b ? a.toFixed(1) : `${a.toFixed(1)}-${b.toFixed(1)}`).join(", ");
}
/** Moments (in seconds) when something touches the face. */
export function coveredMoments(template: Template, heads: { t: number; box: Box }[], acts: Staging["acts"], pages: Page[], logo: ReturnType<typeof logoPlace> | null) {
  const out = { captions: [] as number[], graphics: [] as number[], logo: [] as number[] }, inside = (f: number, r: { start: number; end: number }) => f >= r.start && f < r.end;
  for (const f of heads) {
    if (pages.some((p) => inside(f.t, p)) && touches(f.box, { x: CAPTION.left, y: CAPTION.top + 8, w: W - CAPTION.left - CAPTION.right, h: CAPTION.bottom - CAPTION.top })) out.captions.push(f.t);
    if (acts.some((a) => inside(f.t, { start: a.start + (a.start ? PACE[template].late : 0), end: a.end }) && touches(f.box, a.box))) out.graphics.push(f.t);
    if (logo?.times.some((r) => inside(f.t, r)) && touches(f.box, { x: logo.corner === "left" ? SAFE.left : W - SAFE.left - LOGO.w, y: SAFE.top, ...LOGO })) out.logo.push(f.t);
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
export function keyMoments(template: Template, { views, acts }: Pick<Staging, "views" | "acts">, pages: Page[], seconds: number): { name: string; t: number }[] {
  const out = [{ name: "start", t: 0 }], end = END[template], till = (r: { end: number }) => Math.min(r.end, seconds), last = (r: { end: number }) => till(r) - 0.12;
  for (const [i, v] of views.entries()) if (i && v.move) out.push({ name: `move${i}`, t: v.start + v.move * 0.3 });
  for (const [i, a] of acts.entries()) {
    if (a.kind === "head") continue;
    out.push({ name: `${a.kind}${i + 1}-in`, t: Math.min(last(a), a.start + 0.45) });
    if (a.kind === "deal") { if (a.price !== null && a.price > a.start + 0.5) out.push({ name: `price${i + 1}`, t: Math.min(last(a), a.price + 0.45) }); for (const [k, t] of a.turns.entries()) out.push({ name: `deal${i + 1}-${k + 2}`, t: t + 0.4 }); }
    out.push({ name: a.kind + (i + 1), t: Math.max(a.start, till(a) - 0.45) });
  }
  // One line of captions in the middle of each view.
  for (const [i, v] of views.entries()) { const p = pages.filter((g) => g.end > v.start + 0.7 && g.end <= v.end + 0.1), g = p[p.length >> 1]; if (g) out.push({ name: `${v.kind === "full" ? "full" : "view"}${i + 1}`, t: (g.words.at(-1)!.start + g.end) / 2 }); }
  if (end.over) out.push({ name: "end-comes", t: seconds + end.over * 0.5 });
  out.push({ name: "end-in", t: seconds + Math.max(end.price, end.logo) + 0.15 }, { name: "end", t: seconds + end.seconds - 0.8 });
  return out.map((m) => ({ ...m, t: Math.max(0, m.t) })).sort((a, b) => a.t - b.t).filter((m, i, all) => !i || m.t - all[i - 1].t > 0.12);
}

/** Everything that decides how a picture looks, apart from the reel's own data: the drawing code and its settings. */
async function drawingCode(): Promise<string> {
  const files = (await readdir(REMOTION, { recursive: true })).filter((f) => /\.tsx?$/.test(f)).sort().map((f) => path.join(REMOTION, f));
  // package.json holds the exact versions of Remotion and the fonts.
  const all = [...files, ...["layout.ts", "views.ts", "colors.ts", "../package.json"].map((f) => path.join(import.meta.dirname, f))];
  return hash(...await Promise.all(all.map((f) => readFile(f))), JSON.stringify([FINISHED, KEYFRAMES]));
}
/** After this many seconds a graphic that came in stands completely still. */
const SETTLED = 4;
/**
 * What is to be seen from picture `first` to `last`. A piece is only drawn again when this changes,
 * so whatever has an influence on these pictures must be in here. `files`: a code for the content of each picture and video file.
 */
export function seenIn(p: ReelProps, files: Record<string, string>, first: number, last: number) {
  const from = first / FPS - 0.05, to = last / FPS + 0.05, on = (r: { start: number; end: number }) => r.start <= to && r.end >= from;
  const word = (w: Word) => [w.text, w.start, w.end, !!w.strong], art = <T extends { file: string }>(a: T) => ({ ...a, file: files[a.file] });
  const acts = p.acts.filter(on), has = (...kinds: string[]) => acts.some((a) => kinds.includes(a.kind)), end = last >= p.speechFrames;
  return { first, last, speechFrames: p.speechFrames, video: files[p.video], path: p.path, joins: p.joins, color: p.color, ink: p.ink,
    zooms: p.zooms.filter((z) => on({ start: z.start, end: z.end + 0.4 })),
    // The view before is still to be seen on the way to the next one, and the last one below the end card.
    views: p.views.filter((v) => on({ start: v.start, end: v.end + 1.6 })),
    captions: p.pages.filter(on).map((g) => [g.start, g.end, g.words.map(word)]),
    acts: acts.map((a) => a.kind === "words" ? { ...a, words: a.words.map(word) } : a.kind === "product" ? { ...a, art: art(p.photos[a.photo - 1]) } : a),
    deal: has("deal") ? [p.brand.price, p.brand.offer] : null, name: has("name", "head") ? p.brand.businessName : null,
    logo: p.logo && [has("name", "head", "product") ? [art(p.logo.tile), art(p.logo.clean)] : null, p.logo.times.flatMap((r, i) => on(r) ? [[art(p.logo!.tile), p.logo!.corner, i === 0, from < r.start + SETTLED ? r.start : "still", to > r.end - 0.3 ? r.end : "stays"]] : [])],
    endCard: end ? [p.brand, p.callToAction, p.logo && [art(p.logo.tile), art(p.logo.clean)], p.photos.map(art)] : null };
}

/** The first seconds say what the template is about: Offer always starts with the offer, or else with the price. */
const planFor = (template: Template, plan: Plan, brand: Brand): Plan =>
  template === "offer" && (brand.offer || brand.price) ? { ...plan, hook: { ...plan.hook, show: brand.offer ? "offer" : "price" } } : plan;

/** `fit`: leave out what no longer fits after a correction, instead of stopping. The web app wants a reel, not a riddle. */
export async function renderReel(o: { root: string; dir: string; state: State; edit: Edit; words: SpokenWord[]; brand: Brand; stills?: boolean; fit?: boolean; listener?: Listener }) {
  const { state: s, edit, dir, brand } = o, { template } = edit, seconds = s.frames / FPS, total = s.frames + Math.round(END[template].seconds * FPS), plan = planFor(template, edit.plan, brand);
  const strong = new Set(plan.highlightWords);
  const words = o.words.map((w, i) => ({ ...w, strong: strong.has(i + 1) }));
  const scene = { words, photos: s.photos.length, brand, seconds, productVisible: s.productVisible, joins: s.joins, opening: template === "shop_intro" && !!(brand.businessName || s.logo) };
  const fitted = o.fit ? fitPlan(plan, scene) : null, { timeline, problems } = fitted ?? makeTimeline(plan, scene);
  if (problems.length) throw new Error(`The edit plan cannot be drawn:\n- ${problems.join("\n- ")}`);
  const notes: string[] = [], note = (text: string) => { notes.push(text); console.log(text); };
  if (fitted?.leftOut.length) note(`Left out, because there was no room for it after your change: ${fitted.leftOut.join(", ")}.`);
  const pages = captionPages(words, timeline.heroes), route = facePath(s.faces, s.joins);
  const staging = stage(template, { seconds, timeline, pages, productVisible: s.productVisible, faces: s.faces, brand, photos: s.photos.length, logo: !!s.logo }), { views, acts, zooms } = staging;
  const heads = facesOnScreen(s.faces, { ...staging, path: route, joins: s.joins });
  // Only "New arrival" has a logo over the video, and only while the video fills the screen.
  const place = logoPlace(heads, template === "new_arrival" ? views.filter((v) => v.kind === "full").map((v) => ({ start: v.start + (v.start ? 0.5 : 0.05), end: v.end >= seconds - 0.01 ? seconds + END[template].over : v.end })) : []);

  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-render-"));
  try {
    const pub = path.join(tmp, "public"), cut = path.join(dir, "cut.mp4"), graded = path.join(pub, "graded.mp4");
    await mkdir(pub);
    const logo = s.logo && existsSync(path.join(o.root, s.logo)) ? await prepareLogo(path.join(o.root, s.logo), path.join(pub, "logo.png")) : null;
    const logoCut = logo && await cutOut(path.join(o.root, s.logo!), path.join(pub, "logo-cut.png"), path.join(tmp, "logo.raw"));
    const photos: ReelProps["photos"] = [];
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
    const color = logo?.color ?? DEFAULT_COLOR, theme = themeOf(color, inkOn(color)), ground = { new_arrival: theme.mist, offer: theme.color, shop_intro: theme.cream }[template];
    const tile = logo && { file: "logo.png", width: logo.width, height: logo.height, tile: logo.background !== null };
    const clean = logoCut && await readsOn(path.join(pub, "logo-cut.png"), ground) ? { file: "logo-cut.png", ...logoCut, tile: false } : tile;
    const inputProps: ReelProps = { video: "graded.mp4", speechFrames: s.frames, frames: total, pages, path: route, joins: s.joins, zooms, views, acts, brand,
      callToAction: plan.callToAction, color, ink: theme.onColor, photos,
      logo: tile && { tile, clean: clean!, ...place } };

    const c = coveredMoments(template, heads, acts, pages, tile && place);
    for (const [k, v] of Object.entries(c)) if (v.length) note(`The ${k} may touch the face at ${spans(v)} s.`);

    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir: pub, outDir: path.join(tmp, "bundle") });
    const browser = await openBrowser("chrome");
    try {
      const composition = await selectComposition({ serveUrl, id: DRAWN[template], inputProps, puppeteerInstance: browser });
      if (o.stills) {
        const out = path.join(dir, "stills", template), moments = keyMoments(template, staging, pages, seconds);
        await rm(out, { recursive: true, force: true }); await mkdir(out, { recursive: true });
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
      const cues = cuesFor(template, staging, seconds, brand);
      if (edit.effects.on) await writeFile(fx, new Uint8Array(effectTrack(cues, total / FPS).buffer));
      const files: Record<string, string> = { "graded.mp4": look.name };
      for (const f of await readdir(pub)) if (f !== "graded.mp4") files[f] = hash(await readFile(path.join(pub, f)));
      const code = await drawingCode();
      const names = Array.from({ length: pieceCount(total) }, (_, i) => hash(code, JSON.stringify(seenIn(inputProps, files, i * PIECE, Math.min(total, (i + 1) * PIECE) - 1))));
      const [drawn] = await Promise.all([
        joinPieces({ dir: path.join(dir, template === "new_arrival" ? "pieces" : `pieces-${template}`), names, frames: total, output: silent, progress: (part) => o.listener?.step?.("drawing", part),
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
