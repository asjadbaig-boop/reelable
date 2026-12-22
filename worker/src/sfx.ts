// Small sound effects, calculated here from scratch. No recordings, so no licence is needed.
import { RATE } from "./ffmpeg.ts";
import { END_AT } from "./layout.ts";
import type { Timeline } from "./timeline.ts";

export type Effect = "whoosh" | "pop" | "ding" | "tick";
export type Cue = { t: number; effect: Effect; volume?: number };

/** Repeatable noise, so the same reel always sounds the same. */
function noise(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 31 - 1; }; }

function make(effect: Effect): Float32Array {
  const samples = (d: number) => new Float32Array(Math.round(d * RATE));
  if (effect === "whoosh") {
    // Soft noise through a filter that opens and closes again.
    const x = samples(0.5), rnd = noise(7); let low = 0, band = 0;
    for (let i = 0; i < x.length; i++) {
      const k = i / x.length, f = 300 + 2300 * Math.sin(Math.PI * k) ** 2, g = 2 * Math.sin(Math.PI * f / RATE);
      low += g * band; band += g * (rnd() - low - 0.9 * band);
      x[i] = band * Math.sin(Math.PI * k ** 0.8) ** 2 * 0.3;
    }
    return x;
  }
  if (effect === "pop") {
    const x = samples(0.13); let p = 0;
    for (let i = 0; i < x.length; i++) { const t = i / RATE; p += 2 * Math.PI * (170 + 420 * Math.exp(-t * 45)) / RATE; x[i] = Math.sin(p) * Math.exp(-t * 32) * Math.min(1, t * 900) * 0.24; }
    return x;
  }
  if (effect === "ding") {
    const x = samples(0.9);
    for (let i = 0; i < x.length; i++) { const t = i / RATE; for (const [f, a, d] of [[1318.5, 1, 5], [1975.5, 0.55, 7], [2637, 0.25, 11]]) x[i] += Math.sin(2 * Math.PI * f * t) * a * Math.exp(-t * d) * Math.min(1, t * 400) * 0.06; }
    return x;
  }
  const x = samples(0.04), rnd = noise(3);
  for (let i = 0; i < x.length; i++) { const t = i / RATE; x[i] = (Math.sin(2 * Math.PI * 1900 * t) + rnd() * 0.4) * Math.exp(-t * 160) * 0.09; }
  return x;
}

/** Which sound belongs to which movement. `price` and `offer` say whether these fields are filled. */
export function cuesFor(t: Timeline, speechEnd: number, has: { price: boolean; offer: boolean }): Cue[] {
  const out: Cue[] = [];
  if (t.hook) out.push({ t: 0.04, effect: "whoosh", volume: 0.7 }, { t: 0.3, effect: "pop" });
  for (const c of t.showcases) {
    out.push({ t: c.start - 0.08, effect: "whoosh" }, { t: c.end - 0.3, effect: "whoosh", volume: 0.6 });
    if (has.price) out.push({ t: c.price, effect: "pop" });
    if (has.offer) out.push({ t: c.offer, effect: "ding" });
  }
  for (const c of t.strips) {
    if (has.price && c.show !== "offer") out.push({ t: c.start, effect: "pop" });
    if (has.offer && c.show !== "price") out.push({ t: c.start + (c.show === "both" ? 0.3 : 0), effect: "ding" });
  }
  for (const c of t.heroes) out.push({ t: c.start, effect: "pop", volume: 0.8 });
  for (const z of t.zooms) if (z.kind === "punch") out.push({ t: z.start, effect: "tick", volume: 0.8 });
  out.push({ t: speechEnd - 0.05, effect: "whoosh" });
  if (has.price) out.push({ t: speechEnd + END_AT.price, effect: "pop" });
  if (has.offer) out.push({ t: speechEnd + END_AT.offer, effect: "pop" });
  out.push({ t: speechEnd + END_AT.call, effect: "ding" });
  return out.map((c) => ({ ...c, t: Math.max(0, c.t) }));
}

/** All effects of a reel in one mono track. */
export function effectTrack(cues: Cue[], seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE)), sounds = new Map<Effect, Float32Array>();
  for (const c of cues) {
    if (!sounds.has(c.effect)) sounds.set(c.effect, make(c.effect));
    const s = sounds.get(c.effect)!, at = Math.round(c.t * RATE);
    for (let i = 0; i < s.length; i++) if (at + i >= 0 && at + i < out.length) out[at + i] += s[i] * (c.volume ?? 1);
  }
  return out;
}
