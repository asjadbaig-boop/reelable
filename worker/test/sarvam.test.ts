// Talks to a small pretend Sarvam on this computer. Costs nothing.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { listenOnce, translateOnce } from "../src/listen.ts";
import { transcribe } from "../src/sarvam.ts";

let server: http.Server, dir = "", bodies: string[] = [], answers: [number, unknown][] = [];
const good = { transcript: "namaste ji", language_code: "hi-IN", language_probability: 0.9,
  words: [{ text: "namaste", start: 0.1, end: 0.5 }, { text: "ji", start: null, end: null }] };
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "reel-sarvam-test-"));
  server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (d) => parts.push(d)).on("end", () => {
      bodies.push(`${req.method} ${req.url} ${req.headers["api-subscription-key"]}\n${Buffer.concat(parts).toString("latin1")}`);
      const [status, body] = answers.shift() ?? [200, good];
      res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { SARVAM_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    SARVAM_API_KEY: "test-key", SARVAM_RETRY_MS: "5", MOCK_AI: "false" });
});
after(async () => { server.close(); await rm(dir, { recursive: true, force: true }); });
beforeEach(() => { bodies = []; answers = []; });

const audio = new Float32Array(48000 * 2 * 40).map((_, i) => 0.1 * Math.sin(i / 50));
const chunks = [{ start: 1, end: 11 }, { start: 20, end: 30 }];

test("sends the right fields, lets the service find the language, and moves times to the whole clip", async () => {
  const t = await transcribe(audio, chunks);
  assert.equal(bodies.length, 2);
  for (const s of ["POST /speech-to-text test-key", "saaras:v4", 'name="mode"\r\n\r\nverbatim', 'name="language_code"\r\n\r\nunknown', 'name="timestamp_granularity"\r\n\r\nword', "RIFF"])
    assert.ok(bodies[0].includes(s), s);
  assert.deepEqual(t.words.map((w) => w.text), ["namaste", "ji", "namaste", "ji"]);
  assert.ok(Math.abs(t.words[2].start - 20.1) < 1e-9);
  assert.ok(Math.abs(t.costInr - 20 / 60 * 0.49 * 1.18) < 1e-9);
});
test("the second hearing asks for English without times, and is paid for only once", async () => {
  const [a, b] = [await translateOnce(audio, chunks, dir), await translateOnce(audio, chunks, dir)];
  assert.equal(bodies.length, 2); assert.ok(bodies[0].includes('name="mode"\r\n\r\ntranslate')); assert.ok(!bodies[0].includes("timestamp"));
  assert.deepEqual([a.text, a.fromCache, b.text, b.fromCache], ["namaste ji namaste ji", false, "namaste ji namaste ji", true]);
});
test("tries again when the server is busy", async () => {
  answers = [[429, {}], [503, {}], [200, good]];
  await transcribe(audio, chunks.slice(0, 1));
  assert.equal(bodies.length, 3);
});
test("a wrong key stops at once with a clear message", async () => {
  answers = [[403, {}]];
  await assert.rejects(transcribe(audio, chunks.slice(0, 1)), /did not accept the key/);
  assert.equal(bodies.length, 1);
});
test("the same clip is paid for only once", async () => {
  assert.equal((await listenOnce(audio, chunks, dir)).fromCache, false);
  assert.equal((await listenOnce(audio, chunks, dir)).fromCache, true);
  assert.equal(bodies.length, 2);
});
