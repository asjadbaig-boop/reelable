// Pretend Gemini and Claude on this computer. Costs nothing.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { Brand, type Plan } from "../../shared/plan.ts";
import { look, NOTHING_SEEN, stills } from "../src/analyse.ts";
import { askEnglish, type Heard } from "../src/captions.ts";
import { patience as claudePatience } from "../src/claude.ts";
import { ffmpeg } from "../src/ffmpeg.ts";
import { askGemini, busyAt, patience } from "../src/gemini.ts";
import { askPlan } from "../src/planner.ts";
import { explain, orBusy, TooBusy, type Plain } from "../src/plain.ts";

// A list is sent piece by piece, as Gemini and Claude do. A number in it is a wait in milliseconds, a text is sent as it is.
let server: http.Server, seen: any[] = [], answers: [number, unknown][] = [];
before(async () => {
  server = http.createServer((q, s) => { let b = ""; q.on("data", (d) => b += d).on("end", async () => {
    seen.push({ url: q.url, body: JSON.parse(b) }); const [status, body] = answers.shift()!;
    if (!Array.isArray(body)) return void s.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    s.writeHead(status, { "content-type": "text/event-stream" });
    for (const e of body) {
      if (typeof e === "number") { await sleep(e); continue; }
      // In small pieces, so letters and lines are broken in the middle.
      const bytes = Buffer.from(typeof e === "string" ? e : `event: ${e.event_type ?? e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      for (let i = 0; i < bytes.length; i += 7) s.write(bytes.subarray(i, i + 7));
    }
    // Only Google ends with a line of its own.
    s.end(q.url!.includes("/messages") ? "" : "event: done\ndata: [DONE]\n\n"); }); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { GEMINI_BASE_URL: url, ANTHROPIC_BASE_URL: url, GEMINI_API_KEY: "g-secret", ANTHROPIC_API_KEY: "test",
    GEMINI_MODEL: "gemini-3.8-flash", GEMINI_BACKUP_MODEL: "gemini-3.6-flash", CLAUDE_MODEL: "claude-sonnet-5-6" });
});
after(() => { server.close(); });
beforeEach(() => { seen = []; answers = []; busyAt.clear(); process.env.GEMINI_TIMEOUT_SECONDS = "0.6"; Object.assign(patience, { silence: 0.4, longest: 5 }); Object.assign(claudePatience, { start: 0.4, pause: 0.01 }); });

// The same order as a real answer recorded on 2026-12-22.
const waiting = [": keep-alive\n\n", { event_type: "interaction.created", interaction: { object: "interaction" } }, { event_type: "interaction.status_update", status: "in_progress" }];
const thinking = [{ event_type: "step.start", index: 0, step: { type: "thought" } }, { event_type: "step.delta", index: 0, delta: { type: "thought_summary", content: { type: "text", text: "{hm" } } }];
const piece = (text: string) => ({ event_type: "step.delta", index: 1, delta: { type: "text", text } });
const finished = { event_type: "interaction.completed", interaction: { status: "completed", usage: { total_input_tokens: 1000, total_output_tokens: 100, total_thought_tokens: 100 } } };
/** An answer in three pieces, with a wait before each. */
const gemini = (v: unknown, wait = 0) => { const t = JSON.stringify(v), k = Math.ceil(t.length / 3);
  return [...waiting, ...thinking, ...[0, 1, 2].flatMap((i) => [wait, piece(t.slice(i * k, (i + 1) * k))]), finished]; };
const ask = (schema: z.ZodType = z.object({ a: z.number() })) => askGemini({ what: "test", parts: [{ type: "text", text: "hi" }], schema });
const asked = () => seen.map((q) => q.body.model);
const MAIN = "gemini-3.8-flash", BACKUP = "gemini-3.6-flash";

test("Gemini: an answer in pieces, its model and cost, nothing stored", async () => {
  answers = [[200, gemini({ a: "ଓଡ଼ିଆ नमस्ते hi" })]];
  const r = await ask(z.object({ a: z.string() })) as { value: { a: string }; usage: any };
  assert.equal(r.value.a, "ଓଡ଼ିଆ नमस्ते hi");
  assert.deepEqual([r.usage.service, r.usage.inputTokens, r.usage.outputTokens, r.usage.note], [MAIN, 1000, 200, undefined]);
  assert.ok(r.usage.costUsd > 0); assert.equal(seen[0].body.store, false); assert.equal(seen[0].body.stream, true);
});
test("Gemini busy: the backup is asked once, and the busy model is left alone after that", async () => {
  answers = [[503, {}], [200, gemini({ a: 2 })], [200, gemini({ a: 3 })]];
  const first = await ask(), second = await ask();
  assert.deepEqual(asked(), [MAIN, BACKUP, BACKUP]);
  assert.deepEqual([first.usage.service, second.usage.service], [BACKUP, BACKUP]);
  assert.match(first.usage.note!, /gemini-3\.8-flash is busy, error 503 \(not billed\)/); assert.match(second.usage.note!, /was not asked again/);
});
test("Gemini: both models busy stops after two questions, and says who was asked, for how long and at no cost", async () => {
  answers = [[503, { error: "too many people" }], [429, {}]];
  const e = await ask().then(() => null, (x: TooBusy) => x);
  assert.ok(e instanceof TooBusy && /503.*too many people[^]*429/.test(e.message) && !explain(e).text.includes("503")); assert.deepEqual(asked(), [MAIN, BACKUP]);
  assert.deepEqual(e.usage.map((u) => [u.service, u.costUsd, u.seconds]), [[MAIN, 0, 0], [BACKUP, 0, 0]]);
  // Both rest now, so the next question goes on to Claude without any waiting.
  assert.equal(await orBusy(ask()), null); assert.equal(seen.length, 2);
  busyAt.clear(); answers = [[400, { error: "bad" }]]; await assert.rejects(orBusy(ask()), /400/);
});
test("Gemini silent: the backup is asked while there is still time, and both together never get more than the limit", async () => {
  answers = [[200, [...waiting, 3000]], [200, gemini({ a: 4 })]];
  const r = await ask(); assert.deepEqual(asked(), [MAIN, BACKUP]); assert.match(r.usage.note!, /did not start to answer within 0\.4 s \(not billed\)/);
  busyAt.clear(); answers = [[200, [...waiting, 3000]], [200, [...waiting, 3000]]];
  const began = Date.now(); assert.equal(await orBusy(ask()), null); const took = Date.now() - began; assert.ok(took > 500 && took < 1000, `${took}`);
});
test("Gemini stuck, failing or cut off in the middle: the backup is asked, and the cost warning is kept", async () => {
  for (const [end, why] of [[[3000], /went silent/], [[{ event_type: "error", error: { code: "gateway_timeout", message: "x" } }], /error gateway_timeout/], [[], /broke off/]] as const) {
    busyAt.clear(); seen = []; answers = [[200, [...waiting, ...thinking, piece('{"a'), ...end]], [200, gemini({ a: 5 })]];
    const r = await ask();
    assert.deepEqual([r.value, asked()], [{ a: 5 }, [MAIN, BACKUP]]); assert.match(r.usage.note!, why); assert.match(r.usage.note!, /may bill/);
  }
});
test("Gemini slow but working is not cut off, also when it takes longer than the limit", async () => {
  answers = [[200, gemini({ a: 6 }, 300)]];
  const began = Date.now(), r = await ask();
  assert.ok(Date.now() - began > 800); assert.deepEqual([r.value, asked()], [{ a: 6 }, [MAIN]]);
});
test("Gemini: a wrong key or wrong form stops at once and hides the key", async () => {
  answers = [[400, { error: "bad g-secret" }]];
  await assert.rejects(ask, (e: Error) => !e.message.includes("g-secret")); assert.equal(seen.length, 1);
  answers = [[200, gemini({ a: "x" })]]; await assert.rejects(ask, /wrong form[^]*gemini-3\.8-flash cost Rs 0\.\d\d/);
});
test("Gemini: wrong settings are refused before anything is asked", async () => {
  for (const v of ["20s", "0", "-5", "61"]) { process.env.GEMINI_TIMEOUT_SECONDS = v; await assert.rejects(ask, /GEMINI_TIMEOUT_SECONDS/); }
  process.env.GEMINI_TIMEOUT_SECONDS = ""; process.env.GEMINI_BACKUP_MODEL = "gemini-typo";
  await assert.rejects(ask, /No price known for gemini-typo/); process.env.GEMINI_BACKUP_MODEL = BACKUP;
  assert.equal(seen.length, 0);
});

const start = { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "x", content: [], stop_reason: null, usage: { input_tokens: 100, output_tokens: 1 } } };
const written = (text: string) => ({ type: "content_block_delta", index: 1, delta: { type: "text_delta", text } });
/** An answer in pieces: first some thinking, whose text stays hidden, then two halves of the text. */
const claude = (v: unknown, stop = "end_turn") => { const text = typeof v === "string" ? v : JSON.stringify(v), half = Math.ceil(text.length / 2);
  return [start, { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } }, { type: "content_block_stop", index: 0 }, { type: "ping" },
    { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } }, written(text.slice(0, half)), written(text.slice(half)), { type: "content_block_stop", index: 1 },
    { type: "message_delta", delta: { stop_reason: stop }, usage: { output_tokens: 50 } }, { type: "message_stop" }]; };
const heard: Heard[] = ["हेलो", "यह", "नया", "है"].map((text, i) => ({ id: i + 1, text, start: i, end: i + 0.5 }));
const caption = (from: number, to: number, english: string) => ({ from, to, english, spokenInEnglish: false, sure: 1, heard: "", note: "" });
test("Claude writes the English from both hearings; an answer that leaves out words is refused with its cost", async () => {
  answers = [[200, claude({ captions: [caption(1, 1, "Hello"), caption(2, 4, "this is new")] })]];
  const r = await askEnglish(heard, "Hello, this is new.", "Rani Silk"), q = JSON.stringify(seen[0].body);
  assert.deepEqual([r.value.map((c) => c.english), r.usage.inputTokens, r.usage.outputTokens], [["Hello", "this is new"], 100, 50]);
  for (const t of ["हेलो", "Hello, this is new.", "Rani Silk", "word for word"]) assert.ok(q.includes(t), t);
  for (const [bad, why] of [[claude({ captions: [] }), /only 0 of 4/], [claude("{"), /not JSON/], [claude({ captions: [caption(1, 4, "Hello")] }, "max_tokens"), /stopped early/]] as const) {
    answers = [[200, bad]]; await assert.rejects(askEnglish(heard, "", ""), (e: Plain) => why.test(e.message) && e.usage.length === 1 && explain(e).retryIn === null);
  }
});

const good: Plan = { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [], showcases: [], offerStrips: [], heroWords: [], zooms: [], highlightWords: [1], callToAction: "DM us to order", reason: "ok" };
const input = { words: [{ text: "a", start: 0, end: 1 }], seconds: 1, brand: Brand.parse({}), photos: 0,
  analysis: { summary: "", weakTakes: [], productVisible: [], photos: [], concerns: [] } };
test("Claude: a plan can also be made when nobody could watch the video", async () => {
  answers = [[200, claude(good)]]; await askPlan({ ...input, analysis: NOTHING_SEEN }, () => []);
  assert.match(JSON.stringify(seen[0].body.messages), /could not be watched/);
});
test("Claude: a plan with a small slip is mended and not paid for twice; one that cannot be mended gets one retry with the reasons", async () => {
  const tooLong = (p: Plan) => p.reason === "bad" ? ["the card is too long"] : [];
  answers = [[200, claude({ ...good, reason: "bad" })]];
  const r = await askPlan(input, tooLong, (p) => ({ ...p, reason: `${p.reason}, made to fit` })); assert.deepEqual([r.plan.reason, r.usage.length], ["bad, made to fit", 1]);
  answers = [[200, claude({ ...good, reason: "bad" })], [200, claude(good)]]; seen = [];
  assert.equal((await askPlan(input, tooLong)).usage.length, 2); assert.match(JSON.stringify(seen[1].body.messages), /the card is too long/);
});
test("Claude: two useless plans end with their cost, so the work can go on with a standard plan", async () => {
  answers = [[200, claude("{")], [200, claude({ hook: 1 })]];
  await assert.rejects(askPlan(input, () => []), (e: Plain) => /twice/.test(e.message) && e.usage.length === 2 && e.inr > 0 && explain(e).retryIn === null); assert.equal(seen.length, 2);
});
test("Claude busy or silent: asked twice at most, quickly over, not billed; after a paid answer the cost is kept", async () => {
  const run = () => askPlan(input, () => ["bad"]).then(() => null, (e: TooBusy) => e);
  answers = [[529, {}], [529, {}]]; const busy = await run(); assert.ok(busy instanceof TooBusy); assert.deepEqual([seen.length, busy.inr, explain(busy).retryIn, busy.usage[0].note], [2, 0, 60, "is busy, error 529 (not billed)"]);
  answers = [[529, {}], [200, claude(good)]]; assert.equal((await askPlan(input, () => [])).usage.length, 1);
  answers = [[200, [2000]]]; seen = []; const began = Date.now(), silent = await run(); assert.ok(silent instanceof TooBusy && Date.now() - began < 1000); assert.deepEqual([seen.length, silent.inr], [1, 0]); assert.match(silent.usage[0].note!, /did not start to answer within 0\.4 s \(not billed\)/);
  answers = [[200, [start, written("{")]]]; const broken = await run(); assert.ok(broken instanceof TooBusy && broken.inr > 0); assert.match(broken.usage[0].note!, /broke off.*bills/);
  answers = [[200, claude(good)], [529, {}], [529, {}]]; const late = await run(); assert.deepEqual([explain(late).retryIn, late!.usage.length], [null, 2]);
});
test("Claude: a wrong key and an empty account are explained and stop the work", async () => {
  const run = (status: number, message: string) => { answers = [[status, { type: "error", error: { type: "x", message } }]]; return orBusy(askPlan(input, () => [])).then(() => null, (e: Plain) => explain(e)); };
  assert.deepEqual(await run(400, "Your credit balance is too low"), { retryIn: null, text: "Your Claude credit is used up. Add credit in the Claude Console." });
  assert.match((await run(401, "invalid x-api-key"))!.text, /did not accept the key/);
});

test("the look: Google first; when it is busy Claude gets still pictures with their times; when both fail the work goes on", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-look-test-"));
  try {
    const video = path.join(tmp, "in.mp4"), photo = path.join(tmp, "photo.png"), memory = path.join(tmp, "busy.json");
    await ffmpeg(["-f", "lavfi", "-i", "testsrc=size=360x640:rate=30:duration=5", "-f", "lavfi", "-i", "sine=duration=5", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", video]);
    await ffmpeg(["-f", "lavfi", "-i", "color=red:size=900x300", "-frames:v", "1", photo]);
    const seenIt = { summary: "s", weakTakes: [], productVisible: [{ start: 2, end: 3, what: "cloth" }], photos: [{ photo: 1, shows: "food", match: "no", why: "It shows food." }], concerns: [] };
    let n = 0;
    const run = async (key: string) => { const dir = path.join(tmp, `${n++}`); await mkdir(dir); return look({ video, input: video, key, photos: [photo], heard, second: "Hello, this is new.", tmp: dir, cache: path.join(tmp, "cache"), memory }); };
    answers = [[200, gemini(seenIt)]]; const first = await run("a"); assert.deepEqual([first.by, first.analysis, first.tries.length, asked()], ["video", seenIt, 0, [MAIN]]);
    answers = []; const again = await run("a"); assert.deepEqual([again.by, again.fromCache], ["video", true]);

    seen = []; answers = [[503, {}], [503, {}], [200, claude(seenIt)]]; const second = await run("b");
    assert.deepEqual([second.by, second.pictures, asked()], ["pictures", 4, [MAIN, BACKUP, "claude-sonnet-5-6"]]); assert.deepEqual(second.tries.map((u) => u.service), [MAIN, BACKUP]);
    // The heard words end at 3.5 s. A thing that is seen from 2 s on can be there half a second earlier.
    assert.deepEqual(second.analysis.productVisible, [{ start: 1.5, end: 3.5, what: "cloth" }]);
    const sent = seen[2].body.messages[0].content; assert.deepEqual(sent.map((c: any) => c.text?.slice(0, 18) ?? c.source.media_type), ["Picture at 0.0 s:", "image/jpeg", "Picture at 1.0 s:", "image/jpeg", "Picture at 2.0 s:", "image/jpeg", "Picture at 3.0 s:", "image/jpeg", "Product photo 1:", "image/jpeg", "These words were r"]);

    // Every reel is made by a program of its own. The file tells the next one that Google was busy a moment ago.
    busyAt.clear(); seen = []; answers = [[529, {}], [529, {}]]; const third = await run("c");
    assert.deepEqual([third.by, third.analysis, asked()], ["nobody", NOTHING_SEEN, ["claude-sonnet-5-6", "claude-sonnet-5-6"]]); assert.equal(third.tries.length, 3);
    // The times are right for any number of pictures per second, and a long video gets no more pictures, only fewer per second.
    const count = async (seconds: number, rate: string) => { const dir = await mkdtemp(path.join(tmp, "long-")), v = path.join(dir, "v.mp4");
      await ffmpeg(["-f", "lavfi", "-i", `testsrc=size=36x64:rate=${rate}:duration=${seconds}`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", v]); const s = await stills(v, seconds, dir); return [s.step, s.pictures.length, s.pictures.at(-1)!.label]; };
    assert.deepEqual(await Promise.all([count(5, "30"), count(5, "30000/1001"), count(5, "15"), count(90, "15")]), [[1, 5, "Picture at 4.0 s:"], [1, 5, "Picture at 4.0 s:"], [1, 5, "Picture at 4.0 s:"], [1.5, 60, "Picture at 88.5 s:"]]);
    // A file that cannot be read at all costs nothing and does not stop the work.
    seen = []; const broken = await look({ video: photo, input: photo, key: "d", photos: [], heard, second: "", tmp: path.join(tmp, "0"), cache: path.join(tmp, "cache"), memory }); assert.deepEqual([broken.by, seen.length], ["nobody", 0]);
  } finally { await rm(tmp, { recursive: true, force: true }); }
});
