// npm run previews: the small pictures of the templates that the web app shows when a style is chosen.
// Drawn by the real templates from a sample shop owner. Free. Run it again after a change to the look of a template.
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { existsSync } from "node:fs";
import { copyFile, mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { TEMPLATE_IDS, type Template } from "../../shared/reels.ts";
import type { Edit } from "../../shared/plan.ts";
import { saveJson } from "../src/assets.ts";
import { writeWords } from "../src/captions.ts";
import { ffmpeg, FPS } from "../src/ffmpeg.ts";
import { finishReel, type State } from "../src/reel.ts";
import { FACE, HOLDS, WORDS } from "./words.ts";

const root = path.join(import.meta.dirname, "../.."), dir = path.join(root, "out/previews"), to = path.join(root, "web/public/templates");
/** The moment that says most about each template. */
const BEST: Record<Template, number> = { new_arrival: 6.4, offer: 8.9, shop_intro: 1.5 };

if (existsSync(path.join(root, ".env.local"))) process.loadEnvFile(path.join(root, ".env.local"));
await rm(dir, { recursive: true, force: true });
for (const d of ["assets/logo", "assets/products"]) await mkdir(path.join(dir, d), { recursive: true });
await mkdir(to, { recursive: true });

const serveUrl = await bundle({ entryPoint: path.join(import.meta.dirname, "sample.tsx"), outDir: path.join(dir, "bundle") });
const pick = (id: string) => selectComposition({ serveUrl, id });
await renderStill({ serveUrl, composition: await pick("Product"), output: path.join(dir, "assets/products/1.png") });
await renderStill({ serveUrl, composition: await pick("Logo"), output: path.join(dir, "assets/logo/logo.png") });
const speaker = await pick("Speaker");
await renderMedia({ serveUrl, composition: speaker, codec: "h264", crf: 14, enforceAudioTrack: true, outputLocation: path.join(dir, "cut.mp4") });

const words = WORDS.map((w, i) => ({ ...w, id: i + 1, afterPause: i > 0 && w.start - WORDS[i - 1].end > 0.3, doubt: "" })), no = (text: string) => WORDS.findIndex((w) => w.text === text) + 1;
const state: State = { name: "previews", input: "", assets: path.relative(root, path.join(dir, "assets")), mock: false, frames: speaker.durationInFrames, joins: [], words, productVisible: [HOLDS],
  faces: Array.from({ length: Math.ceil(speaker.durationInFrames / 5) }, (_, i) => ({ t: i * 5 / FPS, ...FACE })), photos: ["out/previews/assets/products/1.png"], logo: "out/previews/assets/logo/logo.png" };
const edit: Edit = { template: "new_arrival", grade: { on: false, exposure: 1, contrast: 1, warmth: 0, saturation: 1 }, music: { on: false, file: "", startSeconds: 0, underSpeech: -34, endCard: -21 }, effects: { on: false, volume: 1 },
  plan: { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [], heroWords: [], showcases: [{ photo: 1, fromWord: no("in"), toWord: no("quality"), priceAtWord: no("many"), offerAtWord: no("very") }],
    offerStrips: [{ fromWord: no("Come"), toWord: no("today"), show: "both" }], zooms: [], highlightWords: [no("new"), no("quality")], callToAction: "Visit our shop today", reason: "" } };
await saveJson(path.join(dir, "state.json"), state); await saveJson(path.join(dir, "edit.json"), edit);
await saveJson(path.join(dir, "assets/brand.json"), { businessName: "Your shop", price: "₹999", offer: "Your offer", phone: "Your phone", address: "Your address" });
await writeFile(path.join(dir, "words.txt"), writeWords(words, "previews"));

for (const id of TEMPLATE_IDS) {
  const { notes } = await finishReel(dir, { template: id }), whole = path.join(dir, `${id}.mp4`), picture = path.join(to, `${id}.webp`);
  if (notes.length) console.log(`${id}: ${notes.join(" ")}`);
  await copyFile(path.join(dir, "reel.mp4"), whole);
  await ffmpeg(["-ss", String(BEST[id]), "-i", whole, "-frames:v", "1", "-vf", "scale=360:640:flags=lanczos", "-c:v", "libwebp", "-quality", "82", picture]);
  console.log(`${id}: ${Math.round((await stat(picture)).size / 1024)} KB`);
}
process.exit(0);
