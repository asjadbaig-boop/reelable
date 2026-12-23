import assert from "node:assert/strict";
import { test } from "node:test";
import { about, Details, emptyFor, endingOf, FULL, guess, jobSeconds, percent, RERENDER, STEPS, watchKey } from "../reels.ts";
import { EDITOR_ONLY, vercelProblems, WEB_NAMES } from "../settings.ts";
import { openStorage, PART_BYTES, partsOf, readParts } from "../storage.ts";

const storage = openStorage({ R2_ACCOUNT_ID: "account", R2_ACCESS_KEY_ID: "id", R2_SECRET_ACCESS_KEY: "very-secret", R2_BUCKET: "bucket" });

test("a link is for one file and a limited time, and does not contain the secret", async () => {
  const url = new URL(await storage.link("me/reels/1/raw video.mov", { method: "PUT", seconds: 600 }));
  assert.equal(url.origin + url.pathname, "https://account.r2.cloudflarestorage.com/bucket/me/reels/1/raw%20video.mov");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "600");
  assert.ok(url.searchParams.get("X-Amz-Signature")); assert.ok(!url.href.includes("very-secret"));
});

test("links with the same start are the same, so a phone does not load a video twice", async () => {
  const since = new Date("2026-12-22T12:00:00Z"), link = () => storage.link("a.mp4", { since, seconds: 43200 });
  assert.equal(await link(), await link());
  assert.equal(new URL(await link()).searchParams.get("X-Amz-Date"), "20261222T120000Z");
});

test("a download link gives the file a harmless name", async () => {
  const url = new URL(await storage.link("a.mp4", { download: 'x"; evil=1\r\n.mp4' }));
  assert.equal(url.searchParams.get("response-content-disposition"), 'attachment; filename="x-evil-1-.mp4"');
});

test("the light version lies next to the full one, and older reels have none", () => {
  assert.equal(watchKey("me/reels/1/full-ab12cd34.mp4"), "me/reels/1/watch-ab12cd34.mp4");
  assert.equal(watchKey("me/reels/1/reel-ab12cd34.mp4"), null); assert.equal(watchKey(null), null);
});

test("large files are cut into parts, and the answer about arrived parts is read", () => {
  assert.equal(partsOf(1), 1); assert.equal(partsOf(PART_BYTES), 1); assert.equal(partsOf(PART_BYTES + 1), 2);
  assert.deepEqual(readParts("<R><Part><PartNumber>2</PartNumber><ETag>&quot;abc&quot;</ETag><Size>10</Size></Part></R>"), [{ n: 2, etag: '"abc"', bytes: 10 }]);
});

test("a large file that is not urgent travels one part at a time, and each part waits for its turn", async (t) => {
  let now = 0, most = 0, turns = 0, open = false;
  t.mock.method(globalThis, "fetch", async (r: Request) => {
    const url = new URL(r.url), n = url.searchParams.get("partNumber");
    if (!n) return new Response(url.searchParams.has("uploads") ? "<UploadId>7</UploadId>" : "<Location>x</Location>");
    if (turns) assert.ok(open, `part ${n} did not wait`);
    most = Math.max(most, ++now); await new Promise((go) => setTimeout(go, 5)); now--;
    return new Response("", { headers: { etag: `"${n}"` } });
  });
  const file = new Blob([new Uint8Array(PART_BYTES * 3 + 5)]), sizes: number[] = [];
  await storage.put("a.mp4", file, "video/mp4", (n) => sizes.push(n));
  assert.equal(most, 3); assert.equal(sizes.reduce((a, b) => a + b), file.size);

  most = 0;
  await storage.put("a.mp4", file, "video/mp4", undefined, async () => { turns++; open = false; await new Promise((go) => setTimeout(go, 5)); open = true; });
  assert.equal(most, 1); assert.equal(turns, 1 + 4);
});

test("videos from phones are accepted, other files are not", () => {
  assert.equal(endingOf("video", "IMG_1.MOV", "video/quicktime"), "mov"); assert.equal(endingOf("video", "clip", "video/mp4"), "mp4");
  assert.equal(endingOf("video", "notes.pdf", "application/pdf"), null); assert.equal(endingOf("video", "a.jpg", "image/jpeg"), null);
  assert.equal(endingOf("picture", "IMG_1.HEIC", ""), "heic"); assert.equal(endingOf("logo", "IMG_1.HEIC", "image/heic"), null); assert.equal(endingOf("logo", "a.svg", "image/svg+xml"), null);
});

test("the progress goes from 0 to 100 without jumping back", () => {
  for (const [job, steps] of [["full", FULL], ["rerender", RERENDER]] as const) for (const video of [null, 12, 33, 180]) {
    const all = steps.flatMap((s) => [percent(s, 0, job, video), percent(s, 0.5, job, video), percent(s, 1, job, video)]);
    assert.equal(all[0], 0); assert.equal(all.at(-1), 100); assert.deepEqual(all, [...all].sort((a, b) => a - b));
  }
  assert.equal(FULL.length, Object.keys(STEPS).length);
});

test("the expected time grows with the video, and is said in plain words", () => {
  assert.ok(jobSeconds("full", 60) > jobSeconds("full", 30)); assert.equal(jobSeconds("full"), jobSeconds("full", 30)); assert.ok(jobSeconds("rerender", 30) < jobSeconds("full", 30));
  assert.deepEqual([3, 12, 41, 60, 89, 100, 290].map(about), ["a few seconds", "about 20 seconds", "about 50 seconds", "about 1 minute", "about 1 minute", "about 2 minutes", "about 5 minutes"]);
});

test("a step that cannot say how far it is still moves, and never claims to be finished", () => {
  const all = [0, 2, 5, 10, 11, 20, 60, 600].map((s) => guess(s, 10));
  assert.equal(all[0], 0); assert.deepEqual(all, [...all].sort((a, b) => a - b)); assert.ok(all.every((k) => k < 1)); assert.equal(guess(10, 10), 0.85);
});

test("details stay exactly as typed, only spaces at the ends go", () => {
  assert.deepEqual(Details.parse({ businessName: " Asha's ", address: " Main Road 1 ", price: "₹3,000", offer: "Buy 1 Get 1 Free" }), { businessName: "Asha's", phone: "", address: "Main Road 1", price: "₹3,000", offer: "Buy 1 Get 1 Free" });
  assert.equal(Details.safeParse({ price: "9".repeat(41) }).success, false); assert.equal(Details.safeParse({ address: "x".repeat(121) }).success, false);
});

test("a style says when exactly what it lives from is empty, and is quiet otherwise", () => {
  const empty = { businessName: "", phone: " ", address: "", price: "", offer: "" };
  assert.equal(emptyFor("new_arrival", empty), "");
  assert.match(emptyFor("offer", empty), /price and offer/); assert.equal(emptyFor("offer", { ...empty, price: "₹99" }), "");
  assert.match(emptyFor("shop_intro", { ...empty, phone: "98" }), /name of your shop/); assert.match(emptyFor("shop_intro", { ...empty, businessName: "Asha" }), /address and phone/);
  assert.equal(emptyFor("shop_intro", { ...empty, businessName: "Asha", address: "Main Road 1" }), "");
});

test("Vercel needs all values of the web app, and never gets a key of the editor", () => {
  const all = Object.fromEntries(WEB_NAMES.map((n) => [n, "value"]));
  assert.deepEqual(vercelProblems(all), []);
  assert.match(vercelProblems({ ...all, R2_BUCKET: " " })[0], /^Missing: R2_BUCKET\. Add it /);
  for (const n of EDITOR_ONLY) {
    const [problem, ...more] = vercelProblems({ ...all, [n]: "very-secret" });
    assert.ok(problem.includes(n)); assert.ok(!problem.includes("very-secret")); assert.equal(more.length, 0); assert.ok(!WEB_NAMES.includes(n));
  }
});
