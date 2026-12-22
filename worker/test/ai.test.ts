// Pretend Gemini and Claude on this computer. Costs nothing.
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { z } from "zod";
import { Brand, type Plan } from "../../shared/plan.ts";
import { askGemini } from "../src/gemini.ts";
import { askPlan } from "../src/planner.ts";

let server: http.Server, seen: any[] = [], answers: [number, unknown][] = [];
before(async () => {
  server = http.createServer((q, s) => { let b = ""; q.on("data", (d) => b += d).on("end", () => {
    seen.push({ url: q.url, body: JSON.parse(b) }); const [status, body] = answers.shift()!;
    s.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body)); }); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(process.env, { GEMINI_BASE_URL: url, ANTHROPIC_BASE_URL: url, GEMINI_API_KEY: "g-secret", ANTHROPIC_API_KEY: "test",
    GEMINI_MODEL: "gemini-3.8-flash", GEMINI_BACKUP_MODEL: "gemini-3.6-flash", CLAUDE_MODEL: "claude-sonnet-5-6" });
});
after(() => { server.close(); });
beforeEach(() => { seen = []; answers = []; });

const gemini = (v: unknown) => ({ status: "completed", steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: JSON.stringify(v) }] }],
  usage: { total_input_tokens: 1000, total_output_tokens: 100, total_thought_tokens: 100 } });
const ask = () => askGemini({ what: "test", parts: [{ type: "text", text: "hi" }], schema: z.object({ a: z.number() }) });
test("Gemini: answer, cost, nothing stored", async () => {
  answers = [[200, gemini({ a: 1 })]];
  const r = await ask();
  assert.equal(r.value.a, 1); assert.ok(r.usage.costUsd > 0); assert.equal(seen[0].body.store, false);
});
test("Gemini busy: the backup is asked once, then it stops", async () => {
  answers = [[503, {}], [200, gemini({ a: 2 })]];
  assert.equal((await ask()).usage.service, "gemini-3.6-flash");
  answers = [[503, {}], [503, {}]]; seen = [];
  await assert.rejects(ask, /503/); assert.equal(seen.length, 2);
});
test("Gemini: a wrong key or wrong form stops at once and hides the key", async () => {
  answers = [[400, { error: "bad g-secret" }]];
  await assert.rejects(ask, (e: Error) => !e.message.includes("g-secret")); assert.equal(seen.length, 1);
  answers = [[200, gemini({ a: "x" })]]; await assert.rejects(ask, /wrong form/);
});

const good: Plan = { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [], showcases: [], offerStrips: [], heroWords: [], zooms: [], highlightWords: [1], callToAction: "DM us to order", reason: "ok" };
const claude = (v: unknown, stop = "end_turn") => ({ id: "m", type: "message", role: "assistant", model: "x", stop_reason: stop,
  content: [{ type: "text", text: typeof v === "string" ? v : JSON.stringify(v) }], usage: { input_tokens: 100, output_tokens: 50 } });
const input = { words: [{ text: "a", start: 0, end: 1 }], seconds: 1, brand: Brand.parse({}), photos: 0,
  analysis: { summary: "", hook: { fromWord: 1, toWord: 1, reason: "" }, weakTakes: [], productVisible: [], highlightWords: [], photos: [], concerns: [] } };
test("Claude: a refused plan gets one retry with the reasons", async () => {
  answers = [[200, claude({ ...good, reason: "bad" })], [200, claude(good)]];
  const r = await askPlan(input, (p) => p.reason === "bad" ? ["the card is too long"] : []);
  assert.equal(r.usage.length, 2); assert.match(JSON.stringify(seen[1].body.messages), /the card is too long/);
});
test("Claude: two bad plans stop the work", async () => {
  answers = [[200, claude("{")], [200, claude({ hook: 1 })]];
  await assert.rejects(askPlan(input, () => []), /twice/); assert.equal(seen.length, 2);
});
