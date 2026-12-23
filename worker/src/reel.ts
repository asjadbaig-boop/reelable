// npm run reel -- "<video>"      makes a finished reel (uses Sarvam, Gemini and Claude; answers are remembered)
// npm run rerender -- <name>     makes it again after corrections. Never uses a paid service.
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { amountsIn, moneyText, moneyWords, priceText } from "../../shared/money.ts";
import { INR_PER_USD } from "../../shared/prices.ts";
import { Edit, upgradePlan, type Analysis, type Plan } from "../../shared/plan.ts";
import { NOT_WATCHED, PLEASE_CHECK, TEMPLATE_IDS, type Step, type Template } from "../../shared/reels.ts";
import { AI_KEYS } from "../../shared/settings.ts";
import { look } from "./analyse.ts";
import { readAssets, readBrand, saveJson } from "./assets.ts";
import { hash, once } from "./cache.ts";
import { askEnglish, CAPTION_RULES, englishPrompt, linesWithoutClaude, makeLines, placeWords, readWords, takesInCaptions, writeWords, type Heard, type Line, type SpokenWord } from "./captions.ts";
import { claudeModel } from "./claude.ts";
import { cutVideo, PRESETS } from "./cut.ts";
import { findFaces, type FacePoint } from "./face.ts";
import { FPS, probe } from "./ffmpeg.ts";
import { geminiSettings, type Usage } from "./gemini.ts";
import { gradedVideo, measureGrade } from "./grade.ts";
import { listenOnce, translateOnce } from "./listen.ts";
import { mockAnalysis, mockEnglish, mockPlan } from "./mock.ts";
import { listTimes, orBusy, Plain, stopwatch, TooBusy, type Cost, type Listener } from "./plain.ts";
import { askPlan, planPrompt, RULES, standardPlan } from "./planner.ts";
import { mapTime, type Range } from "./ranges.ts";
import { renderReel } from "./render-reel.ts";
import { speechModel } from "./sarvam.ts";
import { fitPlan, makeTimeline, mendPlan, oldNumbers, renumber, type Scene } from "./timeline.ts";
import { isFiller, speechWithWords, wordsAfterCut, type Word } from "./transcript.ts";

export const root = path.join(import.meta.dirname, "../..");
const cache = path.join(root, "out/cache");
const show = (p: string) => path.relative(process.cwd(), p);

/** state.json: everything a free re-render needs, next to cut.mp4. */
export type State = { name: string; input: string; assets: string; mock: boolean; frames: number; joins: number[];
  words: SpokenWord[]; productVisible: Range[]; faces: FacePoint[]; photos: string[]; logo: string | null;
  /** What the owner should know: takes that were cut out, and remarks about the video. Missing in reels made before 2026-12-23. */
  notes?: string[] };

/** What cost.json and the reel page keep about one question to Gemini or Claude. */
const usageCost = (u: Usage, paidNow: boolean): Cost => ({ service: u.service, what: u.inputTokens ? `${u.what} (${u.inputTokens} in, ${u.outputTokens} out)` : u.what, inr: u.costUsd * INR_PER_USD, paidNow, seconds: u.seconds, note: u.note });

const NO_SPEECH = "No speech was found in this video. A reel needs someone who speaks clearly, close to the phone.";

/**
 * "Hmm" is not a word: it gets no caption and no number, and where it stands alone its sound is cut out too.
 * Every other word lasts at least a moment, because a word without any length would disappear with the pauses.
 */
export function onlyWords(all: Word[], speech: Range[], seconds: number): { words: Heard[]; gone: Range[] } {
  const words = all.filter((w) => !isFiller(w.text)).map((w, i) => {
    const start = Math.min(w.start, seconds - 0.1);
    return { ...w, id: i + 1, start, end: Math.max(w.end, start + 0.1) };
  });
  return { words, gone: speechWithWords(speech, [], all, seconds).extraRemove };
}

type Options = { keepAll?: boolean; photos?: string[]; wordsOnly?: boolean; stills?: boolean;
  /** For the web app: music can be off and has its own folder, what does not fit is left out, and someone follows the progress. */
  music?: boolean; musicDir?: string; fit?: boolean; listener?: Listener;
  /** Without it, the one in edit.json is used. */
  template?: Template };
class Finished extends Error {}

/** The whole way from a raw video to a finished reel in `dir`. */
export async function makeReel(input: string, dir: string, assetsDir: string, o: Options) {
  const { keepAll = false } = o, name = path.basename(dir), began = Date.now(), watch = stopwatch<Step>("files");
  const listener: Listener = { ...o.listener, step: (s, part) => { watch.to(s); o.listener?.step?.(s, part); } };
  const mock = process.env.MOCK_AI === "true";
  if (!mock) {
    for (const k of AI_KEYS) if (!process.env[k]) throw new Plain(`${k} is missing in .env.local.`);
    geminiSettings(); claudeModel();
  }
  /** Every question to an AI service is printed, and kept for cost.json: who, how long, at what cost. */
  const costs: Cost[] = [], cost = (c: Cost) => {
    costs.push(c); if (c.paidNow) listener.paid?.(c);
    console.log(`    ${c.service}, ${c.what}: ${c.paidNow ? `${c.seconds ?? "?"} s, Rs ${c.inr.toFixed(2)}` : `Rs ${c.inr.toFixed(2)} (saved answer, not paid again)`}${c.note ? ` - ${c.note}` : ""}`);
  };
  /** Also keeps who was asked without a usable answer, and what that cost. */
  const paid = async <T>(work: Promise<T>): Promise<T> => work.catch((e) => { if (e instanceof Plain) for (const u of e.usage) cost(usageCost(u, true)); throw e; });
  const notes: string[] = [];
  // Never lose the owner's corrections.
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
  for (const f of ["words.txt", "edit.json"]) if (existsSync(path.join(dir, f))) {
    const keep = f.replace(".", `-before-${stamp}.`);
    await copyFile(path.join(dir, f), path.join(dir, keep)); console.log(`Your earlier ${f} is kept as ${keep}.`);
  }
  await mkdir(dir, { recursive: true });
  const assets = await readAssets(assetsDir, o.photos, o.musicDir);
  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-"));
  try {
    let lines: Line[] = [], analysis!: Analysis, plan!: Plan;
    const { duration: seconds, hasAudio } = await probe(input);
    if (!hasAudio) throw new Plain("This video has no sound. A reel needs a video in which someone speaks.");
    listener.step?.("listening", 0);
    /** Faces and colours of the cut video. */
    const looks = async (video: string, signal: AbortSignal) => {
      const { width, height } = await probe(video), faces = await findFaces(video, width, height, 6, signal), grade = await measureGrade(video, faces, signal);
      await gradedVideo(video, grade, undefined, signal);
      return { faces, grade };
    };
    const cut = await cutVideo(input, path.join(dir, "cut"), PRESETS.normal, [], async (audio, chunks, speech, upright, early) => {
      console.log("1/5 Listening ...");
      const length = audio.length / 2 / 48000;
      const book = <T extends { costInr: number; fromCache: boolean }>(what: string, work: Promise<T>) => {
        const from = performance.now();
        return work.then((x) => { if (!mock) cost({ service: `sarvam-${speechModel()}`, what, inr: x.costInr, paidNow: !x.fromCache, seconds: Math.round((performance.now() - from) / 1000) }); return x; });
      };
      const words = book("words and times", listenOnce(audio, chunks, cache, speech));
      // The second hearing is only a help. When Sarvam is busy, the captions are written without it.
      const again = mock ? null : book("second hearing", translateOnce(audio, chunks, cache)).catch((e) => { if (e instanceof Plain && e.again) { console.log(e.message); return null; } throw e; });
      // Both are waited for. When one fails, the other one was still paid for and must be remembered.
      await Promise.allSettled([words, again]);
      const t = await words, hearing = await again, second = hearing?.text ?? "";
      const { words: heard, gone: hum } = onlyWords(t.words, speech, length);
      if (!heard.length) throw new Plain(NO_SPEECH);
      const all = keepOf(length, speech, heard);
      /** Something after the message is over: a sound that is not in the captions. */
      const tailAfter = (last: number): Range[] => !keepAll && all.at(-1)!.start > last + 0.8 ? [{ start: last + 0.3, end: length }] : [];
      // The cut starts now, while the AI services are still thinking. Only when a weak take goes as well, it is made again.
      if (!o.wordsOnly) early({ ...t, words: heard, extraRemove: [...hum, ...tailAfter(Math.max(...heard.map((w) => w.end)))] });

      console.log("2/5 Writing the English captions ...");
      listener.step?.("languages", 0);
      if (mock) lines = makeLines(heard, mockEnglish(heard));
      // The look at the video needs only the words that were heard, so it does not wait for the captions.
      const looking = mock || o.wordsOnly ? null : Promise.all([input, ...assets.photos].map((f) => readFile(f)))
        .then((files) => look({ video: upright, input, key: hash(...files), photos: assets.photos, heard, second, tmp, cache, memory: path.join(cache, "google-busy.json") }))
        .then((l) => { for (const u of l.tries) cost(usageCost(u, true)); if (l.usage) cost(usageCost(l.usage, !l.fromCache)); if (l.why) console.log(l.why); return l; });
      const shop = assets.brand.businessName, writing = mock ? null : orBusy(paid(once(cache, hash("english-2", CAPTION_RULES, englishPrompt(heard, second, shop), process.env.CLAUDE_MODEL ?? ""), () => askEnglish(heard, second, shop))))
        .then((a) => { if (a) cost(usageCost(a.value.usage, !a.fromCache)); listener.step?.("watching", 0); return a; });
      if (mock) listener.step?.("watching", 0);
      await Promise.allSettled([writing, looking]);
      const written = await writing;
      if (written) lines = makeLines(heard, written.value.value);
      else if (!mock) {
        lines = linesWithoutClaude(heard, hearing?.parts ?? [{ start: 0, text: second }]);
        notes.push(`${PLEASE_CHECK}Claude was too busy to write the captions. They are the words of Sarvam, the speech service, as they came. Read them all and correct the marked ones.`);
      }
      const spoken = placeWords(lines, heard);
      if (!spoken.length) throw new Plain(NO_SPEECH);

      if (o.wordsOnly) { listWords(spoken); throw new Finished(`Words only. Cost: Rs ${costs.reduce((n, c) => n + c.inr, 0).toFixed(2)}`); }

      const seen = await looking;
      if (seen?.by === "pictures") notes.push(`Google's Gemini was busy, so Claude looked at still pictures of your video instead.`);
      if (seen?.by === "nobody") notes.push(NOT_WATCHED);
      analysis = seen?.analysis ?? mockAnalysis(assets.photos.length);
      for (const p of analysis.photos) if (p.match === "no" && p.photo <= assets.photos.length) notes.push(`${PLEASE_CHECK}product photo ${p.photo} does not seem to belong to this video. ${p.why}`);
      analysis = { ...analysis, weakTakes: takesInCaptions(analysis.weakTakes, lines, spoken) };

      console.log("3/5 Planning the edit ...");
      listener.step?.("planning", 0);
      // The planner sees the words as they will be after the pauses are gone.
      const last = Math.max(...spoken.map((w) => w.end)), tail = tailAfter(last);
      for (const l of lines) if (!l.words.length && heard[l.from - 1].start < last) notes.push(`No caption at ${heard[l.from - 1].start.toFixed(1)} s of the original video, because no words could be made out there.`);
      if (tail.length) {
        notes.push(`Cut out: a sound at ${all.at(-1)!.start.toFixed(1)} s of the original video, after the last word.`);
        console.log(`${notes.at(-1)} Use --keep-all to bring it back.`);
      }
      const kept = minus(all, [...hum, ...tail]);
      const numbered = placeWords(lines, wordsAfterCut(heard, kept));
      if (numbered.length !== spoken.length) throw new Error("A word was lost while planning.");
      const planned = kept.reduce((n, k) => n + k.end - k.start, 0);
      const scene = (remove: number[]): Scene & { order: number[] } => sceneFor(lines, heard, minus(kept, removedRanges(analysis, spoken, remove)), analysis, assets.photos.length, assets.brand);
      const weak = (n: number) => n <= analysis.weakTakes.length && analysis.weakTakes[n - 1].sure >= 0.8;
      const check = (p: Plan) => {
        const bad = p.removeWeakTakes.filter((n) => !weak(n));
        if (bad.length) return [`removeWeakTakes: ${bad.join(", ")} not in the list or less than 80% sure.`];
        const s = scene(p.removeWeakTakes);
        if (s.seconds < planned * 0.6) return ["removeWeakTakes: more than 40% of the video would be gone."];
        return makeTimeline(renumber(p, s.order), s).problems;
      };
      const inTime: Analysis = { ...analysis, productVisible: afterCut(analysis.productVisible, kept).map((r, i) => ({ ...r, what: analysis.productVisible[i]?.what ?? "" })) };
      const request = { words: numbered, seconds: planned, analysis: inTime, brand: assets.brand, photos: assets.photos.length };
      const mend = (p: Plan): Plan | null => {
        const sure = [...new Set(p.removeWeakTakes)].filter(weak), takes = scene(sure).seconds < planned * 0.6 ? [] : sure, s = scene(takes);
        const f = fitPlan(mendPlan(renumber({ ...p, removeWeakTakes: takes }, s.order), s), s);
        return f.problems.length ? null : oldNumbers(f.plan, s.order);
      };
      const mended = (p: Plan) => check(p).length ? mend(p) ?? p : p;
      if (mock) plan = mended(mockPlan(numbered, assets.photos.length));
      else {
        const p = await paid(once(cache, hash("plan-3", RULES, planPrompt(request), process.env.CLAUDE_MODEL ?? ""), () => askPlan(request, check, mend))).catch((e) => {
          // Busy, or paid for a useless answer. A reel with a simple edit is better than no reel.
          if (e instanceof TooBusy || (e instanceof Plain && e.inr)) { console.log(e.message); return null; }
          throw e;
        });
        if (p) { for (const u of p.value.usage) cost(usageCost(u, !p.fromCache)); plan = mended(p.value.plan); }
        else { plan = mended(standardPlan(request)); notes.push("Claude gave no plan for the edit this time, so a standard edit was used: title, product, price and offer at their usual places."); }
      }
      if (keepAll) plan = { ...plan, removeWeakTakes: [] };
      for (const n of plan.removeWeakTakes) {
        const t = analysis.weakTakes[n - 1];
        notes.push(`Cut out: "${spoken.slice(t.fromWord - 1, t.toWord).map((w) => w.text).join(" ")}" (${t.kind}: ${t.reason})`);
        console.log(`${notes.at(-1)} Use --keep-all to bring it back.`);
      }
      console.log("4/5 Cutting ...");
      listener.step?.("cutting", 0);
      return { ...t, words: heard, extraRemove: [...removedRanges(analysis, spoken, plan.removeWeakTakes), ...hum, ...tail] };
    }, looks);
    if (!cut.transcript) throw new Plain(NO_SPEECH);

    // What was heard is cut first and gets its English after that, so no caption can fall into a pause that is gone.
    const placed = placeWords(lines, cut.words as Heard[]), money = moneyWords(placed.map((w) => w.text)), words = placed.map((w, i) => ({ ...w, text: money[i] })), order = words.map((w) => w.id);
    const keep = cut.report.kept.map((k) => ({ start: k.start, end: k.end }));
    let at = 0; const joins = keep.slice(0, -1).map((k) => at += k.end - k.start);
    const { faces, grade } = cut.after!;
    const state: State = { name, input: path.basename(input), assets: path.relative(root, assetsDir), mock, frames: cut.frames, joins, words,
      productVisible: afterCut(analysis.productVisible, keep), faces, photos: assets.photos.map((p) => path.relative(root, p)), logo: assets.logo && path.relative(root, assets.logo), notes: [...notes, ...analysis.concerns] };
    const edit: Edit = { template: o.template ?? "new_arrival", plan: renumber(plan, order), grade,
      music: { on: o.music ?? true, file: assets.music ? path.relative(root, assets.music) : "", startSeconds: 0, underSpeech: -34, endCard: -21 }, effects: { on: true, volume: 1 } };
    await saveJson(path.join(dir, "state.json"), state);
    await saveJson(path.join(dir, "edit.json"), edit);
    await saveJson(path.join(dir, "analysis.json"), analysis);
    await writeFile(path.join(dir, "words.txt"), writeWords(words, name));
    const total = costs.reduce((n, c) => n + c.inr, 0), now = costs.filter((c) => c.paidNow).reduce((n, c) => n + c.inr, 0);
    let times: Partial<Record<Step, number>> = {};
    const saveCost = () => mock ? null : saveJson(path.join(dir, "cost.json"), { secondsForThisRun: Math.round((Date.now() - began) / 1000), secondsOfEachStep: times, totalInr: round(total), paidInThisRunInr: round(now), inrPerUsd: INR_PER_USD, items: costs.map((c) => ({ ...c, inr: round(c.inr) })) });
    await saveCost();

    console.log("5/5 Drawing the reel ...");
    const drawn = await finishReel(dir, { ...o, listener });
    times = watch.all();
    await saveCost();
    listWords(words);
    console.log(`\nTimes: ${listTimes(times)}`);
    for (const c of analysis.concerns) console.log(`Note: ${c}`);
    console.log(mock ? "\nSample answers were used. Nothing was paid." : `\nCost of this reel: Rs ${total.toFixed(2)} (paid in this run: Rs ${now.toFixed(2)})`);
    console.log(`Clip was ${seconds.toFixed(1)} s. Correct words in ${show(path.join(dir, "words.txt"))}, then: npm run rerender -- ${name}`);
    return drawn;
  } finally { await rm(tmp, { recursive: true, force: true }); }
}

function listWords(words: SpokenWord[]) {
  console.log("\nCaptions, CHECK = doubtful:");
  for (const p of Map.groupBy(words, (w) => w.phrase).values()) console.log(`  ${p[0].start.toFixed(2).padStart(6)}  ${p[0].doubt ? "CHECK" : "     "} ${p.map((w) => w.text).join(" ")}${p[0].doubt ? `   <- ${p[0].doubt}` : ""}`);
}

const round = (n: number) => Math.round(n * 10000) / 10000;

/** Rough version of the pause removal, only so the planner can think in final times. */
function keepOf(seconds: number, speech: Range[], words: Word[]): Range[] {
  const pad = PRESETS.normal.padding, out: Range[] = [];
  for (const s of [...speech, ...words].map((r) => ({ start: Math.max(0, r.start - pad), end: Math.min(seconds, r.end + pad) })).sort((a, b) => a.start - b.start)) {
    const l = out.at(-1);
    if (l && s.start - l.end < PRESETS.normal.minSilence - 2 * pad) l.end = Math.max(l.end, s.end); else out.push(s);
  }
  return out;
}

/** The sound of a weak take, up to the middle of the quiet on both sides. */
export function removedRanges(a: Analysis, words: Word[], takes: number[]): Range[] {
  return takes.flatMap((n) => {
    const t = a.weakTakes[n - 1], first = t && words[t.fromWord - 1], last = t && words[t.toWord - 1];
    if (!first || !last) return [];
    const before = words[t.fromWord - 2]?.end ?? 0, next = words[t.toWord]?.start ?? last.end + 0.3;
    return [{ start: Math.max((before + first.start) / 2, first.start - 0.15), end: Math.min((last.end + next) / 2, last.end + 0.3) }];
  });
}

function minus(keep: Range[], gone: Range[]): Range[] {
  return gone.reduce((k, g) => k.flatMap((r) => [{ start: r.start, end: Math.min(r.end, g.start) }, { start: Math.max(r.start, g.end), end: r.end }].filter((x) => x.end - x.start > 0.02)
    .filter((x, i, a) => i === 0 || x.start !== a[0].start)), keep);
}

function afterCut(times: Range[], keep: Range[]): Range[] {
  return times.flatMap((v) => keep.flatMap((k) => {
    const start = Math.max(v.start, k.start), end = Math.min(v.end, k.end);
    const at = end > start ? mapTime(start, keep) : null;
    return at === null ? [] : [{ start: at, end: at + end - start }];
  }));
}

function sceneFor(lines: Line[], heard: Heard[], keep: Range[], a: Analysis, photos: number, brand: Scene["brand"]) {
  const words = placeWords(lines, wordsAfterCut(heard, keep));
  let at = 0; const joins = keep.slice(0, -1).map((k) => at += k.end - k.start);
  return { words, order: words.map((w) => w.id), photos, brand, joins, seconds: keep.reduce((n, k) => n + k.end - k.start, 0), productVisible: afterCut(a.productVisible, keep) };
}

/** The free part. Reads only files. Returns everything the owner should know about this reel. */
export async function finishReel(dir: string, o: Pick<Options, "stills" | "fit" | "listener" | "template"> = {}): Promise<{ notes: string[] }> {
  o.listener?.step?.("drawing", 0);
  const state: State = JSON.parse(await readFile(path.join(dir, "state.json"), "utf8"));
  const saved = JSON.parse(await readFile(path.join(dir, "edit.json"), "utf8"));
  const e = Edit.safeParse({ ...saved, plan: upgradePlan(saved.plan) });
  if (!e.success) throw new Error(`edit.json: ${z.prettifyError(e.error)}`);
  const texts = readWords(await readFile(path.join(dir, "words.txt"), "utf8"), state.words.length);
  const words = state.words.map((w, i) => ({ ...w, text: texts[i] }));
  // The files keep what the owner typed. Only here it gets the Indian form.
  const typed = await readBrand(path.join(root, state.assets)), brand = { ...typed, price: priceText(typed.price), offer: moneyText(typed.offer) };
  const { notes } = await renderReel({ root, dir, state, edit: { ...e.data, template: o.template ?? e.data.template }, words, brand, stills: o.stills, fit: o.fit, listener: o.listener });
  return { notes: [...state.notes ?? [], ...otherPrice(brand.price, words.map((w) => w.text).join(" ")), ...notes] };
}
/** Compared anew each time, so the remark goes as soon as the owner has corrected the price or the captions. */
export function otherPrice(price: string, said: string): string[] {
  const typed = amountsIn(price), spoken = [...new Set(amountsIn(said))];
  if (!typed.length || !spoken.length || spoken.some((n) => typed.includes(n))) return [];
  return [`${PLEASE_CHECK}you typed the price ${price}, but in the video ${spoken.map((n) => moneyText(`₹${n}`)).join(" and ")} is said.`];
}

async function main() {
  const envFile = path.join(root, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
    rerender: { type: "boolean" }, name: { type: "string" }, assets: { type: "string" }, "keep-all": { type: "boolean" },
    photo: { type: "string", multiple: true }, "words-only": { type: "boolean" }, stills: { type: "boolean" }, template: { type: "string" } } });
  const clean = (t: string) => t.normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "reel";
  if (positionals.length !== 1) throw new Error('Use: npm run reel -- "test-clips/<file>" [--name <text>] [--assets <folder>] [--keep-all]\n       [--photo <file name>] [--words-only] [--stills] [--template <name>]\n  or: npm run rerender -- <name> [--stills] [--template <name>]');
  // "Shop intro", "shop-intro" and "shop_intro" are the same.
  const template = v.template === undefined ? undefined : TEMPLATE_IDS.find((t) => t === v.template!.trim().toLowerCase().replace(/[\s-]+/g, "_"));
  if (v.template !== undefined && !template) throw new Error(`There is no template "${v.template}". Use one of these: ${TEMPLATE_IDS.join(", ")}.`);
  if (v.rerender) {
    // Without keys a paid call is impossible, not just unlikely.
    for (const k of ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
    const dir = path.join(root, "out", clean(positionals[0]));
    if (!existsSync(path.join(dir, "state.json"))) throw new Error(`There is no reel called "${positionals[0]}" in /out. Make it first with npm run reel.`);
    // Kept, so that the next correction is drawn in the same template.
    if (template) await saveJson(path.join(dir, "edit.json"), { ...JSON.parse(await readFile(path.join(dir, "edit.json"), "utf8")), template });
    await finishReel(dir, { stills: v.stills });
    console.log("Paid services used: none.");
    return;
  }
  const input = path.resolve(positionals[0]);
  if (!existsSync(input)) throw new Error(`File not found: ${positionals[0]} (put quotes around names with spaces)`);
  const name = clean(v.name ?? path.parse(input).name) + (process.env.MOCK_AI === "true" ? "-MOCK" : "");
  await makeReel(input, path.join(root, "out", name), path.resolve(v.assets ?? path.join(root, "test-assets")), {
    keepAll: v["keep-all"], photos: v.photo, wordsOnly: v["words-only"], stills: v.stills, template });
}
if (import.meta.main) main().catch((e) => {
  if (e instanceof Finished) { console.log(`\n${e.message}`); return; }
  console.error(`\nStopped: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; });
