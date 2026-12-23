// Small sums with colours, for the worker and for the drawing code.
const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const toHex = (p: ArrayLike<number>) => `#${[0, 1, 2].map((i) => Math.round(p[i]).toString(16).padStart(2, "0")).join("")}`;
/** k = 0 is the first colour, k = 1 the second one. */
export const blend = (a: string, b: string, k: number) => { const p = parts(a), q = parts(b); return toHex(p.map((v, i) => v + (q[i] - v) * k)); };
/** 0 is black, 1 is white, as bright as the eye sees it. */
export function brightness(hex: string): number {
  const [r, g, b] = parts(hex).map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** 1: no difference. 21: black on white. Letters need at least 4.5 to be easy to read. */
export const contrast = (a: string, b: string) => { const [p, q] = [brightness(a), brightness(b)].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05); };
/** White or black text, whichever is easier to read on the colour. */
export const inkOn = (hex: string) => brightness(hex) > 0.36 ? "#111111" : "#ffffff";
/** The colour itself, or only as much darker as it takes until `good` is true. */
export function darker(hex: string, good: (c: string) => boolean, from = 0): string {
  for (let k = from; k < 1; k += 0.04) { const c = blend(hex, "#000000", k); if (good(c)) return c; }
  return "#000000";
}

/** A real colour, not white, grey, black or a pale tone. */
const vivid = (r: number, g: number, b: number) => { const hi = Math.max(r, g, b); return hi >= 40 && (hi - Math.min(r, g, b)) / hi >= 0.35; };
/** Soft black for shops with a black and white logo. */
const PLAIN = "#2b2629";
/**
 * The colour of the shop, from the pixels of its logo: the background when that is a real colour, else the strongest colour inside.
 * `ground`: the colour of the background, null when it is see-through.
 */
export function shopColor(rgba: Uint8Array, ground: number[] | null): string {
  if (ground && vivid(ground[0], ground[1], ground[2])) return toHex(ground);
  const step = 4 * Math.max(1, Math.floor(rgba.length / 4 / 160_000)), hues = Array.from({ length: 24 }, () => ({ n: 0, sum: [0, 0, 0], weight: 0 }));
  let own = 0;
  for (let i = 0; i < rgba.length; i += step) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    if (rgba[i + 3] < 200 || (ground && Math.abs(r - ground[0]) + Math.abs(g - ground[1]) + Math.abs(b - ground[2]) < 60)) continue;
    own++;
    if (!vivid(r, g, b)) continue;
    const hi = Math.max(r, g, b), d = hi - Math.min(r, g, b), hue = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
    // Pixels at the edge of a letter are mixed with the background, so the purest ones count most.
    const h = hues[Math.round(hue * 4) % 24], w = (d / hi) ** 4; h.n++; h.weight += w; [r, g, b].forEach((v, c) => { h.sum[c] += v * w; });
  }
  const best = hues.reduce((a, b) => b.weight > a.weight ? b : a);
  if (best.n > own * 0.03) return toHex(best.sum.map((v) => v / best.weight));
  return ground && brightness(toHex(ground)) < 0.1 ? toHex(ground) : PLAIN;
}
