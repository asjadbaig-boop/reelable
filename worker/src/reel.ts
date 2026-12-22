// npm run reel -- "<video>"      makes a finished reel (uses Sarvam, Gemini and Claude; answers are remembered)
// npm run rerender -- <name>     makes it again after corrections. Never uses a paid service.
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { INR_PER_USD } from "../../shared/prices.ts";
import { Edit, upgradePlan, type Analysis, type Plan } from "../../shared/plan.ts";
import { AI_KEYS } from "../../shared/settings.ts";
import { analyse } from "./analyse.ts";
import { readAssets, readBrand, saveJson } from "./assets.ts";
import { hash, once } from "./cache.ts";
import { cutVideo, PRESETS } from "./cut.ts";
import { findFaces, type FacePoint } from "./face.ts";
import { FPS, probe } from "./ffmpeg.ts";
import { askGemini, geminiSettings, type Usage } from "./gemini.ts";
import { measureGrade } from "./grade.ts";
import { HeardWords, joinLanguages, languagePrompt, lettersOf, readWords, writeWords, type Phrase, type SpokenWord } from "./language.ts";
import { listenOnce } from "./listen.ts";
import { mockAnalysis, mockHeard, mockPlan } from "./mock.ts";
import { Plain, type Cost, type Listener } from "./plain.ts";
import { askPlan, planPrompt, RULES } from "./planner.ts";
import { mapTime, type Range } from "./ranges.ts";
import { renderReel } from "./render-reel.ts";
import { wavPart } from "./sarvam.ts";
import { fitPlan, makeTimeline, renumber, type Scene } from "./timeline.ts";
import { isFiller, speechWithWords, wordsAfterCut, type Word } from "./transcript.ts";

export const root = path.join(import.meta.dirname, "../..");
const cache = path.join(root, "out/cache");
const show = (p: string) => path.relative(process.cwd(), p);

/** state.json: everything a free re-render needs, next to cut.mp4. */
export type State = { name: string; input: string; assets: string; mock: boolean; frames: number; joins: number[];
  words: SpokenWord[]; productVisible: Range[]; faces: FacePoint[]; photos: string[]; logo: string | null;
  /** What the owner should know: takes that were cut out, and remarks about the video. Missing in reels made before 2026-12-23. */
  notes?: string[] };

/** Shows which model answered and what it cost, and keeps the same for cost.json. */
function usageCost(u: Usage, paidNow: boolean): Cost {
  const inr = u.costUsd * INR_PER_USD, took = u.seconds === undefined ? "" : ` in ${u.seconds} s`;
  console.log(`    ${u.service}, ${u.what}: Rs ${inr.toFixed(2)}${paidNow ? took : " (saved answer, not paid again)"}`);
  return { service: u.service, what: `${u.what} (${u.inputTokens} in, ${u.outputTokens} out)`, inr, paidNow, seconds: u.seconds, note: u.note };
}

const NO_SPEECH = "No speech was found in this video. A reel needs someone who speaks clearly, close to the phone.";

/** Phrases for the second hearing: speech with a pause of 0.25 s or more on both sides. */
function phrasesOf(speech: Range[], seconds: number): Range[] {
  const out: Range[] = [];
  for (const s of speech) { const l = out.at(-1); if (l && s.start - l.end < 0.25) l.end = s.end; else out.push({ ...s }); }
  return out.map((s) => ({ start: Math.max(0, s.start - 0.15), end: Math.min(seconds, s.end + 0.15) }));
}

/**
 * "Hmm" is not a word: it gets no caption and no number, and where it stands alone its sound is cut out too.
 * A word whose time was lost gets a moment, because a word without any length would disappear with the pauses.
 */
export function onlyWords(all: SpokenWord[], speech: Range[], seconds: number): { words: SpokenWord[]; gone: Range[] } {
  const words = all.filter((w) => !isFiller(w.text)).map((w, i) => {
    const start = Math.min(w.start, seconds - 0.1);
    return { ...w, id: i + 1, ...(w.end > start && start === w.start ? {} : { start, end: start + 0.1 }) };
  });
  return { words, gone: speechWithWords(speech, [], all, seconds).extraRemove };
}

type Options = { main: "odia" | "hindi"; keepAll?: boolean; photos?: string[]; wordsOnly?: boolean; stills?: boolean;
  /** For the web app: music can be off and has its own folder, what does not fit is left out, and someone follows the progress. */
  music?: boolean; musicDir?: string; fit?: boolean; listener?: Listener };
class Finished extends Error {}

/** The whole way from a raw video to a finished reel in `dir`. */
export async function makeReel(input: string, dir: string, assetsDir: string, o: Options) {
  const { main, keepAll = false, listener } = o, name = path.basename(dir);
  const began = Date.now();
  const mock = process.env.MOCK_AI === "true";
  if (!mock) {
    for (const k of AI_KEYS) if (!process.env[k]) throw new Plain(`${k} is missing in .env.local.`);
    geminiSettings();
  }
  const costs: Cost[] = [], cost = (c: Cost) => { costs.push(c); if (c.paidNow) listener?.paid?.(c); };
  /** Also counts what was paid for an answer that turned out to be useless. */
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
    let spoken: SpokenWord[] = [], analysis!: Analysis, plan!: Plan;
    const { duration: seconds, hasAudio } = await probe(input);
    if (!hasAudio) throw new Plain("This video has no sound. A reel needs a video in which someone speaks.");
    listener?.step?.("listening", 0);
    const cut = await cutVideo(input, path.join(dir, "cut"), PRESETS.normal, [], async (audio, chunks, speech) => {
      console.log("1/5 Listening ...");
      const length = audio.length / 2 / 48000;
      const t = await listenOnce(audio, chunks, cache, { mode: "verbatim", language: main === "hindi" ? "hi-IN" : "od-IN" }, speech);
      if (!mock) cost({ service: "sarvam", what: "words and times", inr: t.costInr, paidNow: !t.fromCache });
      if (!t.words.length) throw new Plain(NO_SPEECH);

      console.log("2/5 Checking the language of each word ...");
      listener?.step?.("languages", 0);
      const phrases: Phrase[] = [];
      const parts = phrasesOf(speech, length);
      if (!mock) for (const part of parts) {
        const p = await listenOnce(audio, [part], cache, { mode: "codemix", language: "unknown" }, speech, part);
        phrases.push({ ...part, language: p.language, words: p.words });
        cost({ service: "sarvam", what: "second hearing of a phrase", inr: p.costInr, paidNow: !p.fromCache });
      }
      if (mock) spoken = joinLanguages(t.words, mockHeard(t.words), []);
      else {
        const wav = wavPart(audio, { start: 0, end: length }), prompt = languagePrompt(t.words, main);
        const heard = await paid(once(cache, hash("languages-1", wav, prompt), async () => {
          const a = await askGemini({ what: "language of each word", schema: HeardWords, parts: [{ type: "audio", data: wav.toString("base64"), mime_type: "audio/wav" }, { type: "text", text: prompt }] });
          // Checked before it is remembered, or every new try would get the same useless answer.
          try { joinLanguages(t.words, a.value.words, phrases); } catch (e) { throw new Plain((e as Error).message, { usage: [a.usage] }); }
          return a;
        }));
        cost(usageCost(heard.value.usage, !heard.fromCache));
        spoken = joinLanguages(t.words, heard.value.value.words, phrases);
      }
      const hum = onlyWords(spoken, speech, length);
      spoken = hum.words;
      if (!spoken.length) throw new Plain(NO_SPEECH);

      if (o.wordsOnly) { listWords(spoken); throw new Finished(`Words only. Cost: Rs ${costs.reduce((n, c) => n + c.inr, 0).toFixed(2)}`); }

      console.log("3/5 Watching the video ...");
      listener?.step?.("watching", 0);
      if (mock) analysis = mockAnalysis(spoken, assets.photos.length);
      else {
        const files = await Promise.all([input, ...assets.photos].map((f) => readFile(f)));
        const a = await paid(once(cache, hash("analysis-1", ...files, JSON.stringify(spoken)), () => analyse(input, assets.photos, spoken, tmp)));
        cost(usageCost(a.value.usage, !a.fromCache));
        analysis = a.value.value;
      }

      console.log("4/5 Planning the edit ...");
      listener?.step?.("planning", 0);
      // The planner sees the words as they will be after the pauses are gone.
      const all = keepOf(length, speech, spoken), last = Math.max(...spoken.map((w) => w.end));
      // Something after the message is over: a sound, or a remark to someone else, that is not in the main transcript.
      const tail = !keepAll && all.at(-1)!.start > last + 0.8 ? [{ start: last + 0.3, end: length }] : [];
      if (tail.length) {
        const extra = phrases.flatMap((p) => p.words).filter((w) => w.start > last + 0.8).map((w) => w.text).join(" ");
        notes.push(`Cut out: a sound at ${all.at(-1)!.start.toFixed(1)} s, after the last word.${extra ? ` It sounded like "${extra}".` : ""}`);
        console.log(`${notes.at(-1)} Use --keep-all to bring it back.`);
      }
      const kept = minus(all, [...hum.gone, ...tail]);
      const numbered = wordsAfterCut(spoken, kept);
      if (numbered.length !== spoken.length) throw new Error("A word was lost while planning.");
      const planned = kept.reduce((n, k) => n + k.end - k.start, 0);
      const scene = (remove: number[]): Scene & { order: number[] } => sceneFor(spoken, kept, removedRanges(analysis, spoken, remove), analysis, assets.photos.length, assets.brand);
      const check = (p: Plan) => {
        const bad = p.removeWeakTakes.filter((n) => n > analysis.weakTakes.length || analysis.weakTakes[n - 1].sure < 0.8);
        if (bad.length) return [`removeWeakTakes: ${bad.join(", ")} not in the list or less than 80% sure.`];
        const s = scene(p.removeWeakTakes);
        if (s.seconds < planned * 0.6) return ["removeWeakTakes: more than 40% of the video would be gone."];
        return makeTimeline(renumber(p, s.order), s).problems;
      };
      const inTime: Analysis = { ...analysis, productVisible: afterCut(analysis.productVisible, kept).map((r, i) => ({ ...r, what: analysis.productVisible[i]?.what ?? "" })) };
      const request = { words: numbered, seconds: planned, analysis: inTime, brand: assets.brand, photos: assets.photos.length };
      /** Without removed takes the numbers of the words stay as they are, so the smaller plan can be used at once. */
      const rescue = (p: Plan) => { const f = fitPlan({ ...p, removeWeakTakes: [] }, scene([])); return f.problems.length ? null : f.plan; };
      if (mock) { const p = mockPlan(numbered, assets.photos.length), bad = check(p); plan = bad.length ? rescue(p) ?? p : p; if (bad.length) console.log(`Sample plan: ${bad.join(" ")}`); }
      else {
        const p = await paid(once(cache, hash("plan-2", RULES, planPrompt(request), process.env.CLAUDE_MODEL ?? ""), () => askPlan(request, check, rescue)));
        for (const u of p.value.usage) cost(usageCost(u, !p.fromCache));
        plan = p.value.plan;
      }
      if (keepAll) plan = { ...plan, removeWeakTakes: [] };
      for (const n of plan.removeWeakTakes) {
        const t = analysis.weakTakes[n - 1];
        notes.push(`Cut out: "${spoken.slice(t.fromWord - 1, t.toWord).map((w) => w.text).join(" ")}" (${t.kind}: ${t.reason})`);
        console.log(`${notes.at(-1)} Use --keep-all to bring it back.`);
      }
      const gone = [...removedRanges(analysis, spoken, plan.removeWeakTakes), ...hum.gone, ...tail];
      listener?.step?.("cutting", 0);
      return { ...t, words: spoken, extraRemove: gone };
    });
    if (!cut.transcript) throw new Plain(NO_SPEECH);

    const words = cut.words as SpokenWord[], order = words.map((w) => w.id);
    const keep = cut.report.kept.map((k) => ({ start: k.start, end: k.end }));
    let at = 0; const joins = keep.slice(0, -1).map((k) => at += k.end - k.start);
    const small = await probe(cut.output);
    const faces = await findFaces(cut.output, small.width, small.height, 6);
    const state: State = { name, input: path.basename(input), assets: path.relative(root, assetsDir), mock, frames: cut.frames, joins, words,
      productVisible: afterCut(analysis.productVisible, keep), faces, photos: assets.photos.map((p) => path.relative(root, p)), logo: assets.logo && path.relative(root, assets.logo), notes: [...notes, ...analysis.concerns] };
    const edit: Edit = { plan: renumber(plan, order), grade: await measureGrade(cut.output, faces),
      music: { on: o.music ?? true, file: assets.music ? path.relative(root, assets.music) : "", startSeconds: 0, underSpeech: -34, endCard: -21 }, effects: { on: true, volume: 1 } };
    await saveJson(path.join(dir, "state.json"), state);
    await saveJson(path.join(dir, "edit.json"), edit);
    await saveJson(path.join(dir, "analysis.json"), analysis);
    await writeFile(path.join(dir, "words.txt"), writeWords(words, name));
    const total = costs.reduce((n, c) => n + c.inr, 0), now = costs.filter((c) => c.paidNow).reduce((n, c) => n + c.inr, 0);
    const saveCost = () => mock ? null : saveJson(path.join(dir, "cost.json"), { secondsForThisRun: Math.round((Date.now() - began) / 1000), totalInr: round(total), paidInThisRunInr: round(now), inrPerUsd: INR_PER_USD, items: costs.map((c) => ({ ...c, inr: round(c.inr) })) });
    await saveCost();

    console.log("5/5 Drawing the reel ...");
    const drawn = await finishReel(dir, o);
    await saveCost();
    listWords(words);
    for (const c of analysis.concerns) console.log(`Note: ${c}`);
    console.log(mock ? "\nSample answers were used. Nothing was paid." : `\nCost of this reel: Rs ${total.toFixed(2)} (paid in this run: Rs ${now.toFixed(2)})`);
    console.log(`Clip was ${seconds.toFixed(1)} s. Correct words in ${show(path.join(dir, "words.txt"))}, then: npm run rerender -- ${name}`);
    return drawn;
  } finally { await rm(tmp, { recursive: true, force: true }); }
}

function listWords(words: SpokenWord[]) {
  console.log(`\nWords (${words.length}), CHECK = doubtful:`);
  words.forEach((w, i) => console.log(`  ${String(i + 1).padStart(2)}  ${w.start.toFixed(2).padStart(6)}  ${w.language.padEnd(7)} ${w.doubt ? "CHECK" : "     "} ${w.text}${w.doubt ? `   <- ${w.doubt}` : ""}`));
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

function sceneFor(spoken: SpokenWord[], kept: Range[], gone: Range[], a: Analysis, photos: number, brand: Scene["brand"]) {
  const keep = minus(kept, gone), words = wordsAfterCut(spoken, keep);
  let at = 0; const joins = keep.slice(0, -1).map((k) => at += k.end - k.start);
  return { words, order: words.map((w) => w.id), photos, brand, joins, seconds: keep.reduce((n, k) => n + k.end - k.start, 0), productVisible: afterCut(a.productVisible, keep) };
}

/** The free part. Reads only files. Returns everything the owner should know about this reel. */
export async function finishReel(dir: string, o: Pick<Options, "stills" | "fit" | "listener"> = {}): Promise<{ notes: string[] }> {
  o.listener?.step?.("drawing", 0);
  const state: State = JSON.parse(await readFile(path.join(dir, "state.json"), "utf8"));
  const saved = JSON.parse(await readFile(path.join(dir, "edit.json"), "utf8"));
  const e = Edit.safeParse({ ...saved, plan: upgradePlan(saved.plan) });
  if (!e.success) throw new Error(`edit.json: ${z.prettifyError(e.error)}`);
  const texts = readWords(await readFile(path.join(dir, "words.txt"), "utf8"), state.words.length);
  const words = state.words.map((w, i) => ({ ...w, text: texts[i], language: lettersOf(texts[i]) ?? w.language }));
  const brand = await readBrand(path.join(root, state.assets));
  const { notes } = await renderReel({ root, dir, state, edit: e.data, words, brand, stills: o.stills, fit: o.fit, listener: o.listener });
  return { notes: [...state.notes ?? [], ...notes] };
}

async function main() {
  const envFile = path.join(root, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
    rerender: { type: "boolean" }, name: { type: "string" }, assets: { type: "string" }, "keep-all": { type: "boolean" },
    language: { type: "string" }, photo: { type: "string", multiple: true }, "words-only": { type: "boolean" }, stills: { type: "boolean" } } });
  const clean = (t: string) => t.normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "reel";
  if (positionals.length !== 1) throw new Error('Use: npm run reel -- "test-clips/<file>" [--name <text>] [--assets <folder>] [--keep-all]\n       [--language hindi|odia] [--photo <file name>] [--words-only] [--stills]\n  or: npm run rerender -- <name> [--stills]');
  if (v.rerender) {
    // Without keys a paid call is impossible, not just unlikely.
    for (const k of ["SARVAM_API_KEY", "GEMINI_API_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
    const dir = path.join(root, "out", clean(positionals[0]));
    if (!existsSync(path.join(dir, "state.json"))) throw new Error(`There is no reel called "${positionals[0]}" in /out. Make it first with npm run reel.`);
    await finishReel(dir, { stills: v.stills });
    console.log("Paid services used: none.");
    return;
  }
  if (v.language && v.language !== "hindi" && v.language !== "odia") throw new Error("--language must be hindi or odia: the main language of the speaker.");
  const input = path.resolve(positionals[0]);
  if (!existsSync(input)) throw new Error(`File not found: ${positionals[0]} (put quotes around names with spaces)`);
  const name = clean(v.name ?? path.parse(input).name) + (process.env.MOCK_AI === "true" ? "-MOCK" : "");
  await makeReel(input, path.join(root, "out", name), path.resolve(v.assets ?? path.join(root, "test-assets")), {
    keepAll: v["keep-all"], main: v.language === "hindi" ? "hindi" : "odia", photos: v.photo, wordsOnly: v["words-only"], stills: v.stills });
}
if (import.meta.main) main().catch((e) => {
  if (e instanceof Finished) { console.log(`\n${e.message}`); return; }
  console.error(`\nStopped: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; });
