// Where things go on the 1080x1920 picture. Used by the worker's checks and by Remotion.
import type { FacePoint } from "./face.ts";
import type { Range } from "./ranges.ts";

export const W = 1080, H = 1920;
/** Kept free for Instagram's own buttons and text. Instagram gives no official numbers for normal Reels. */
export const SAFE = { top: 236, bottom: 400, left: 48, right: 150 };
export const CAPTION = { left: 70, right: 150, top: 1402, bottom: 1520 };
export const LOGO = { w: 176, h: 112 };
/** Product scene: the speaker moves into this window, so nothing covers them. */
export const PANEL = { x: 600, y: SAFE.top, w: 432, h: 764, scale: 0.62 };
export const PRODUCT = { x: 48, y: 340, w: 500, h: 650 };
/** Room for price and offer below the product. Right edge stays clear of Instagram's buttons. */
export const DEAL = { x: 60, y: 1030, w: 870, h: 350 };
export const HOOK_SECONDS = 2.3;
export const END_SECONDS = 4;
/** The brand colour sweeps over the last picture for this long, then the end card builds up. */
export const SWEEP = 0.3;
/** When each part of the end card comes in, in seconds. The sounds use the same times. */
export const END_AT = { logo: 0.2, product: 0.3, price: 0.68, offer: 0.98, call: 1.45 };

export type Box = { x: number; y: number; w: number; h: number };

/** Whole head in pixels. The detector's box ends at the forehead and chin, so hair and beard are added. */
export function head(f: FacePoint): Box {
  const w = (f.w ?? 0.4) * W, h = (f.h ?? 0.4) * H;
  return { x: f.x * W - w * 0.58, y: f.y * H - h * 0.85, w: w * 1.16, h: h * 1.5 };
}

/** Only the face, from forehead to chin. Hair and beard may be close to graphics, the face may not. */
export function face(f: FacePoint): Box {
  const w = (f.w ?? 0.4) * W, h = (f.h ?? 0.4) * H;
  return { x: f.x * W - w / 2, y: f.y * H - h / 2, w, h: h * 1.01 };
}

/** Does a box touch the head? The head is an oval, so corners do not count. */
export function touches(h: Box, b: Box): boolean {
  const cx = h.x + h.w / 2, cy = h.y + h.h / 2;
  const x = Math.min(b.x + b.w, Math.max(b.x, cx)), y = Math.min(b.y + b.h, Math.max(b.y, cy));
  return ((x - cx) / (h.w / 2)) ** 2 + ((y - cy) / (h.h / 2)) ** 2 < 1;
}

/** Room between the logo and a face, and the shortest time for which it is worth showing. */
const LOGO_AIR = 26, LOGO_LEAST = 1.5;
/** The logo over the video is only there while it is clear of the face. It goes to the top corner where that is longer. `from` and `to`: the time in which it may be there. */
export function logoPlace(heads: { t: number; box: Box }[], from: number, to: number): { corner: "left" | "right"; times: Range[] } {
  const [right, left] = (["right", "left"] as const).map((corner) => {
    const box = { x: (corner === "left" ? SAFE.left : W - SAFE.left - LOGO.w) - LOGO_AIR, y: SAFE.top - LOGO_AIR, w: LOGO.w + 2 * LOGO_AIR, h: LOGO.h + 2 * LOGO_AIR }, times: Range[] = [];
    let start = from;
    const free = (end: number) => { if (end - start >= LOGO_LEAST) times.push({ start, end }); };
    // Faces are looked for a few times a second, so a little time on both sides belongs to each hit.
    for (const h of heads) if (h.t > from - 0.2 && h.t < to && touches(h.box, box)) { free(h.t - 0.2); start = Math.max(start, h.t + 0.2); }
    free(to);
    return { corner, times };
  }), long = (p: typeof left) => p.times.reduce((n, r) => n + r.end - r.start, 0);
  return long(left) > long(right) + 0.01 ? left : right;
}

export type PathPoint = { t: number; piece: number; x: number; y: number; shift: number; chin: number };

/**
 * How far to move the picture up, so a face close to the camera stays above the captions.
 * It looks half a second around each moment and moves slowly, so it is not noticed.
 */
export function facePath(faces: FacePoint[], joins: number[] = []): PathPoint[] {
  // Each piece between two cuts is on its own, so a change of height is hidden by the cut.
  const piece = (t: number) => joins.filter((j) => j <= t + 1e-6).length;
  const need = faces.map((f) => {
    const b = head(f);
    const wanted = Math.max(0, b.y + b.h + 14 - CAPTION.top);
    // Hair may leave the picture at the top, the face may not.
    return { t: f.t, v: Math.min(wanted, 420, Math.max(0, b.y - 120, face(f).y - 110)) };
  });
  const near = (t: number, r: number) => need.filter((n) => Math.abs(n.t - t) <= r + 1e-6 && piece(n.t) === piece(t));
  const widest = need.map((n) => ({ t: n.t, v: Math.max(...near(n.t, 0.5).map((q) => q.v)) }));
  return faces.map((f) => {
    const close = (n: { t: number }) => Math.abs(n.t - f.t) <= 0.5 + 1e-6 && piece(n.t) === piece(f.t);
    const w = widest.filter(close), c = faces.filter(close);
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    return { t: f.t, piece: piece(f.t), x: mean(c.map((q) => q.x)) * W, y: mean(c.map((q) => q.y)) * H, shift: mean(w.map((q) => q.v)),
      chin: Math.max(...c.map((q) => { const b = head(q); return b.y + b.h; })) };
  });
}

export function pathAt(all: PathPoint[], t: number, joins: number[] = []): PathPoint {
  const now = joins.filter((j) => j <= t + 1e-6).length, own = all.filter((p) => p.piece === now), path = own.length ? own : all;
  if (path.length === 0) return { t, piece: 0, x: W / 2, y: H * 0.42, shift: 0, chin: H * 0.6 };
  const i = path.findIndex((p) => p.t >= t);
  if (i === 0) return path[0];
  if (i < 0) return path[path.length - 1];
  const a = path[i - 1], b = path[i], k = (t - a.t) / (b.t - a.t), mix = (p: number, q: number) => p + (q - p) * k;
  return { t, piece: now, x: mix(a.x, b.x), y: mix(a.y, b.y), shift: mix(a.shift, b.shift), chin: mix(a.chin, b.chin) };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The window that shows the video, and the video's size and place inside it. `card` goes from 0 to 1. */
export function videoPlace(p: PathPoint, card: number, zoom: number) {
  const s = PANEL.scale;
  const box = { x: mix(0, PANEL.x, card), y: mix(0, PANEL.y, card), w: mix(W, PANEL.w, card), h: mix(H, PANEL.h, card) };
  // Zoom towards the face, but never so far down that the chin reaches the captions.
  const limit = CAPTION.top + p.shift - 14;
  const still = zoom > 1.001 ? Math.min(limit, Math.max(p.y, (p.chin * zoom - limit) / (zoom - 1))) : p.y;
  const full = { x: p.x * (1 - zoom), y: still * (1 - zoom) - p.shift };
  const small = { x: clamp(PANEL.w / 2 - s * p.x, PANEL.w - s * W, 0), y: clamp(PANEL.h * 0.46 - s * p.y, PANEL.h - s * H, 0) };
  return { box, scale: mix(zoom, s, card), x: mix(full.x, small.x, card), y: mix(full.y, small.y, card), radius: 36 * card };
}

export type Zoom = { start: number; end: number; kind: "punch" | "slow"; hard: boolean };
/** Size of the picture at a moment. `hard`: the zoom ends at a cut, so it may end at once. */
export function zoomAt(zooms: Zoom[], t: number): number {
  const z = zooms.find((q) => t >= q.start - 1e-6 && t < q.end + (q.hard ? -1e-6 : 0.35));
  if (!z) return 1;
  const smooth = (k: number) => { const c = clamp(k, 0, 1); return 1 - (1 - c) ** 3; };
  const top = z.kind === "punch" ? 0.12 * smooth((t - z.start) / 0.22) + 0.02 * clamp((t - z.start) / 2, 0, 1)
    : 0.09 * clamp((t - z.start) / (z.end - z.start), 0, 1);
  return 1 + top * (t > z.end ? 1 - smooth((t - z.end) / 0.35) : 1);
}

/** Free room for graphics during a time: above the head or below the chin, whichever is larger. */
export function freeZone(faces: FacePoint[], path: PathPoint[], joins: number[], zooms: Zoom[], from: number, to: number, bottom = CAPTION.top - 26): Box {
  let top = 330, chin = 900;
  const seen = faces.filter((f) => f.t >= from - 0.1 && f.t <= to + 0.1);
  if (seen.length) { top = Infinity; chin = 0; }
  for (const f of seen) {
    const v = videoPlace(pathAt(path, f.t, joins), 0, zoomAt(zooms, f.t)), low = face(f);
    top = Math.min(top, head(f).y * v.scale + v.y); chin = Math.max(chin, (low.y + low.h) * v.scale + v.y);
  }
  const above = { x: SAFE.left, y: SAFE.top, w: W - 2 * SAFE.left, h: Math.min(620, top - 16 - SAFE.top) };
  const low = Math.max(chin + 12, SAFE.top), below = { x: 60, y: low, w: W - 60 - SAFE.right, h: bottom - low };
  return above.h > below.h ? above : below;
}
