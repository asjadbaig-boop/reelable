import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused, sendParts } from "../lib/send.ts";

const quick = { pause: async () => {} }, soon = () => new Promise<void>((r) => setTimeout(r, 1));

test("every part is sent once, never more than three at a time", async () => {
  const sent: number[] = []; let now = 0, most = 0;
  await sendParts([1, 2, 3, 4, 5, 6, 7], async (n) => { most = Math.max(most, ++now); await soon(); sent.push(n); now--; }, quick);
  assert.deepEqual(sent.sort(), [1, 2, 3, 4, 5, 6, 7]); assert.equal(most, 3);
});

test("a part that got lost is sent again, the others are not", async () => {
  const tries: Record<number, number> = {}, waits: number[] = [];
  await sendParts([1, 2, 3], async (n) => { tries[n] = (tries[n] ?? 0) + 1; if (n === 2 && tries[n] < 4) throw new Error("lost"); }, { pause: async (ms) => { waits.push(ms); } });
  assert.deepEqual(tries, { 1: 1, 2: 4, 3: 1 }); assert.deepEqual(waits, [1000, 2000, 4000]);
});

test("after five tries it ends with the error, and a clear no is not tried again", async () => {
  let tries = 0;
  await assert.rejects(sendParts([1], async () => { tries++; throw new Error("lost"); }, quick), /lost/); assert.equal(tries, 5);
  tries = 0;
  await assert.rejects(sendParts([1], async () => { tries++; throw new Refused("no"); }, quick), /no/); assert.equal(tries, 1);
});

test("nothing is sent before the phone is ready, and nothing after a stop", async () => {
  const stop = new AbortController(), sent: number[] = []; let open!: () => void;
  const ready = new Promise<void>((r) => { open = r; }), work = sendParts([1, 2, 3, 4], async (n) => { sent.push(n); if (n === 2) stop.abort(new Error("stopped")); await soon(); }, { ...quick, lanes: 1, ready: () => ready, signal: stop.signal });
  await soon(); assert.deepEqual(sent, []); open();
  await assert.rejects(work, /stopped/); assert.deepEqual(sent, [1, 2]);
});

test("the progress counts all parts, and a lost part is taken back", async () => {
  const seen: number[] = []; let first = true;
  await sendParts([1, 2], async (n, moved) => { moved(5); if (n === 2 && first) { first = false; throw new Error("lost"); } moved(10); }, { ...quick, lanes: 1, moved: (b) => seen.push(b) });
  assert.deepEqual(seen, [5, 10, 15, 10, 15, 20]);
});
