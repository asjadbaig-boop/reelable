// Pretend Gemini and Claude on this computer. Costs nothing.
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { Brand, type Plan } from "../../shared/plan.ts";
import { NOTHING_SEEN, orWithout } from "../src/analyse.ts";
import { askEnglish, type Heard } from "../src/captions.ts";
import { askGemini, busyAt } from "../src/gemini.ts";
import { askPlan } from "../src/planner.ts";
import { explain, type Plain } from "../src/plain.ts";

// A list is sent piece by piece, as Gemini does. A number in it is a wait in milliseconds, a text is sent as it is.
let server: http.Server, seen: any[] = [], answers: [number, unknown][] = [];
before(async () => {
  server = http.createServer((q, s) => { let b = ""; q.on("data", (d) => b += d).on("end", async () => {
    seen.push({ url: q.url, body: JSON.parse(b) }); const [status, body] = answers.shift()!;
    if (!Array.isArray(body)) return void s.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    s.writeHead(status, { "content-type": "text/event-stream" });
    for (const e of body) {
      if (typeof e === "number") { await sleep(e); continue; }
      // In small pieces, so letters and lines are broken in the middle.
      const bytes = Buffer.from(typeof e === "string" ? e : `event: ${e.event_type}\ndata: ${JSON.stringify(e)}\n\n`);
      for (let i = 0; i < bytes.length; i += 7) s.write(bytes.subarray(i, i + 7));
    }
    s.end("event: done\ndata: [DONE]\n\n"); }); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { GEMINI_BASE_URL: url, ANTHROPIC_BASE_URL: url, GEMINI_API_KEY: "g-secret", ANTHROPIC_API_KEY: "test",
    GEMINI_MODEL: "gemini-3.8-flash", GEMINI_BACKUP_MODEL: "gemini-3.6-flash", CLAUDE_MODEL: "claude-sonnet-5-6" });
});
after(() => { server.close(); });
beforeEach(() => { seen = []; answers = []; busyAt.clear(); process.env.GEMINI_TIMEOUT_SECONDS = "0.3"; });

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
  assert.match(first.usage.note!, /gemini-3\.8-flash is busy, error 503 \(not billed\)/); assert.match(second.usage.note!, /was not asked/);
});
test("Gemini: both models busy stops after two questions", async () => {
  answers = [[503, { error: "too many people" }], [429, {}]];
  await assert.rejects(ask, (e: Plain) => /503.*too many people[^]*429/.test(e.message) && explain(e).retryIn && !explain(e).text.includes("503")); assert.deepEqual(asked(), [MAIN, BACKUP]);
});
test("Gemini: when both models are busy the work can go on without the answer, but never after another mistake", async () => {
  answers = [[503, {}], [503, {}]]; assert.equal(await orWithout(ask(), true), null);
  answers = [[503, {}], [503, {}]]; await assert.rejects(orWithout(ask(), false), /too busy/);
  answers = [[400, { error: "bad" }]]; await assert.rejects(orWithout(ask(), true), /400/);
});
test("Gemini silent: after the limit the backup is asked", async () => {
  answers = [[200, [...waiting, 3000]], [200, gemini({ a: 4 })]];
  const began = Date.now(), r = await ask();
  assert.ok(Date.now() - began < 1500); assert.deepEqual(asked(), [MAIN, BACKUP]);
  assert.match(r.usage.note!, /did not start to answer within 0\.3 s \(not billed\)/);
});
test("Gemini stuck, failing or cut off in the middle: the backup is asked, and the cost warning is kept", async () => {
  for (const [end, why] of [[[3000], /went silent/], [[{ event_type: "error", error: { code: "gateway_timeout", message: "x" } }], /error gateway_timeout/], [[], /broke off/]] as const) {
    busyAt.clear(); seen = []; answers = [[200, [...waiting, ...thinking, piece('{"a'), ...end]], [200, gemini({ a: 5 })]];
    const r = await ask();
    assert.deepEqual([r.value, asked()], [{ a: 5 }, [MAIN, BACKUP]]); assert.match(r.usage.note!, why); assert.match(r.usage.note!, /may bill/);
  }
});
test("Gemini slow but working is never cut off, also when it takes longer than the limit", async () => {
  answers = [[200, gemini({ a: 6 }, 200)]];
  const began = Date.now(), r = await ask();
  assert.ok(Date.now() - began > 500); assert.deepEqual([r.value, asked()], [{ a: 6 }, [MAIN]]);
});
test("Gemini: a wrong key or wrong form stops at once and hides the key", async () => {
  answers = [[400, { error: "bad g-secret" }]];
  await assert.rejects(ask, (e: Error) => !e.message.includes("g-secret")); assert.equal(seen.length, 1);
  answers = [[200, gemini({ a: "x" })]]; await assert.rejects(ask, /wrong form[^]*gemini-3\.8-flash cost Rs 0\.\d\d/);
});
test("Gemini: wrong settings are refused before anything is asked", async () => {
  for (const v of ["20s", "0", "-5", "999"]) { process.env.GEMINI_TIMEOUT_SECONDS = v; await assert.rejects(ask, /GEMINI_TIMEOUT_SECONDS/); }
  process.env.GEMINI_TIMEOUT_SECONDS = ""; process.env.GEMINI_BACKUP_MODEL = "gemini-typo";
  await assert.rejects(ask, /No price known for gemini-typo/); process.env.GEMINI_BACKUP_MODEL = BACKUP;
  assert.equal(seen.length, 0);
});

const claude = (v: unknown, stop = "end_turn") => ({ id: "m", type: "message", role: "assistant", model: "x", stop_reason: stop,
  content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v) }], usage: { input_tokens: 100, output_tokens: 50 } });
const heard: Heard[] = ["हेलो", "यह", "नया", "है"].map((text, i) => ({ id: i + 1, text, start: i, end: i + 0.5 }));
const caption = (from: number, to: number, english: string) => ({ from, to, english, spokenInEnglish: false, sure: 1, heard: "", note: "" });
test("Claude writes the English from both hearings; an answer that leaves out words is refused with its cost", async () => {
  answers = [[200, claude({ captions: [caption(1, 1, "Hello"), caption(2, 4, "this is new")] })]];
  const r = await askEnglish(heard, "Hello, this is new.", "Rani Silk"), q = JSON.stringify(seen[0].body);
  assert.deepEqual([r.value.map((c) => c.english), r.usage.inputTokens], [["Hello", "this is new"], 100]);
  for (const t of ["हेलो", "Hello, this is new.", "Rani Silk", "word for word"]) assert.ok(q.includes(t), t);
  for (const [bad, why] of [[claude({ captions: [] }), /only 0 of 4/], [claude("{"), /not JSON/], [claude({ captions: [caption(1, 4, "Hello")] }, "max_tokens"), /stopped early/]] as const) {
    answers = [[200, bad]]; await assert.rejects(askEnglish(heard, "", ""), (e: Plain) => why.test(e.message) && e.usage.length === 1 && explain(e).retryIn === null);
  }
});

const good: Plan = { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [], showcases: [], offerStrips: [], heroWords: [], zooms: [], highlightWords: [1], callToAction: "DM us to order", reason: "ok" };
const input = { words: [{ text: "a", start: 0, end: 1 }], seconds: 1, brand: Brand.parse({}), photos: 0,
  analysis: { summary: "", hook: { fromWord: 1, toWord: 1, reason: "" }, weakTakes: [], productVisible: [], highlightWords: [], photos: [], concerns: [] } };
test("Claude: a plan can also be made when nobody could watch the video", async () => {
  answers = [[200, claude(good)]]; await askPlan({ ...input, analysis: NOTHING_SEEN }, () => []);
  assert.match(JSON.stringify(seen[0].body.messages), /could not be watched/);
});
test("Claude: a refused plan gets one retry with the reasons", async () => {
  answers = [[200, claude({ ...good, reason: "bad" })], [200, claude(good)]];
  const r = await askPlan(input, (p) => p.reason === "bad" ? ["the card is too long"] : []);
  assert.equal(r.usage.length, 2); assert.match(JSON.stringify(seen[1].body.messages), /the card is too long/);
});
test("Claude: two bad plans stop the work", async () => {
  answers = [[200, claude("{")], [200, claude({ hook: 1 })]];
  await assert.rejects(askPlan(input, () => []), (e: Plain) => /twice/.test(e.message) && e.usage.length === 2 && explain(e).retryIn === null); assert.equal(seen.length, 2);
});
test("Claude: a plan that breaks the rules twice is made to fit, because it was paid for", async () => {
  answers = [[200, claude(good)], [200, claude({ ...good, reason: "second" })]];
  const r = await askPlan(input, () => ["too close"], (p) => ({ ...p, reason: `${p.reason}, made to fit` }));
  assert.equal(r.plan.reason, "second, made to fit"); assert.equal(r.usage.length, 2);
});
test("Claude: busy is free and tried again later; busy after a paid answer is not; an empty account is explained", async () => {
  const failing = (e: Plain) => ({ ...explain(e), paid: e.usage.length }), run = () => askPlan(input, () => ["bad"]).then(() => null, failing);
  answers = [[529, {}], [529, {}]]; assert.deepEqual([(await run())!.retryIn, seen.length], [180, 2]);
  answers = [[200, claude(good)], [529, {}], [529, {}]]; const late = await run(); assert.deepEqual([late!.retryIn, late!.paid], [null, 1]);
  answers = [[400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } }]]; const empty = await run();
  assert.deepEqual([empty!.retryIn, empty!.text], [null, "Your Claude credit is used up. Add credit in the Claude Console."]);
});
