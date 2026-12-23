// Small sound effects, calculated here from scratch. No recordings, so no licence is needed.
import { RATE } from "./ffmpeg.ts";
import type { Brand } from "../../shared/plan.ts";
import type { Template } from "../../shared/reels.ts";
import { END, type Staging } from "./views.ts";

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

/** Which sound belongs to which movement. Every template has its own feel. An empty price or offer makes no sound. */
export function cuesFor(template: Template, { views, acts, zooms }: Staging, speechEnd: number, brand: Pick<Brand, "price" | "offer">): Cue[] {
  const out: Cue[] = [], end = END[template], cue = (t: number, effect: Effect, volume = 1) => out.push({ t: Math.max(0, t), effect, volume });
  if (template === "shop_intro") {
    // Calm: a soft breath when the picture moves, and one bell with the name of the shop.
    for (const v of views.slice(1)) cue(v.start, "whoosh", 0.4);
    cue(speechEnd, "whoosh", 0.5); cue(speechEnd + end.logo, "ding", 0.7);
    return out;
  }
  const quick = template === "offer";
  for (const v of views.slice(1)) if (quick) cue(v.start, "tick"); else cue(v.start - 0.05, "whoosh", 0.7);
  for (const a of acts) {
    if (a.kind === "title") { cue(0.04, "whoosh", 0.7); cue(0.3, "pop"); }
    if (a.kind === "words") cue(a.start, "pop", 0.8);
    if (a.kind === "deal") {
      if (a.price !== null) cue(a.price, "pop");
      if (a.offer !== null) cue(a.offer, quick ? "pop" : "ding", quick ? 0.6 : 1);
    }
  }
  for (const z of zooms) if (z.kind === "punch" && views.some((v) => v.kind === "full" && z.start >= v.start && z.start < v.end)) cue(z.start, "tick", 0.8);
  cue(speechEnd - 0.05, "whoosh");
  if (brand.price) cue(speechEnd + end.price, "pop");
  if (brand.offer) cue(speechEnd + end.offer, "pop");
  cue(speechEnd + end.call, "ding");
  return out;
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
