// Where things go on the 1080x1920 picture. Used by the worker's checks and by Remotion.
import type { FacePoint } from "./face.ts";

export const W = 1080, H = 1920;
/** Kept free for Instagram's own buttons and text. Instagram gives no official numbers for normal Reels. */
export const SAFE = { top: 236, bottom: 400, left: 48, right: 150 };
export const CAPTION = { left: 70, right: 150, top: 1402, bottom: 1520 };
export const LOGO = { x: SAFE.left, y: SAFE.top, w: 210, h: 96 };
/** While a product card is shown, the speaker moves into this window and nothing covers them. */
export const PANEL = { x: 524, y: SAFE.top, w: 516, h: 1140, scale: 0.72 };
export const CARD = { x: SAFE.left, y: 356, w: 452, h: 600 };
export const PRICE = { x: SAFE.left, y: 980, w: 452, h: 396 };
export const HOOK_SECONDS = 2.2;
export const END_SECONDS = 3.2;

export type Box = { x: number; y: number; w: number; h: number };

/** Whole head in pixels. The detector's box ends at the forehead and chin, so hair and beard are added. */
export function head(f: FacePoint): Box {
  const w = (f.w ?? 0.4) * W, h = (f.h ?? 0.4) * H;
  return { x: f.x * W - w * 0.58, y: f.y * H - h * 0.85, w: w * 1.16, h: h * 1.5 };
}

/** Does a box touch the head? The head is an oval, so corners do not count. */
export function touches(h: Box, b: Box): boolean {
  const cx = h.x + h.w / 2, cy = h.y + h.h / 2;
  const x = Math.min(b.x + b.w, Math.max(b.x, cx)), y = Math.min(b.y + b.h, Math.max(b.y, cy));
  return ((x - cx) / (h.w / 2)) ** 2 + ((y - cy) / (h.h / 2)) ** 2 < 1;
}

export type PathPoint = { t: number; piece: number; x: number; y: number; shift: number };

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
    return { t: f.t, v: Math.min(wanted, 420, Math.max(0, b.y - 120)) };
  });
  const near = (t: number, r: number) => need.filter((n) => Math.abs(n.t - t) <= r + 1e-6 && piece(n.t) === piece(t));
  const widest = need.map((n) => ({ t: n.t, v: Math.max(...near(n.t, 0.5).map((q) => q.v)) }));
  return faces.map((f) => {
    const close = (n: { t: number }) => Math.abs(n.t - f.t) <= 0.5 + 1e-6 && piece(n.t) === piece(f.t);
    const w = widest.filter(close), c = faces.filter(close);
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    return { t: f.t, piece: piece(f.t), x: mean(c.map((q) => q.x)) * W, y: mean(c.map((q) => q.y)) * H, shift: mean(w.map((q) => q.v)) };
  });
}

export function pathAt(all: PathPoint[], t: number, joins: number[] = []): PathPoint {
  const now = joins.filter((j) => j <= t + 1e-6).length, own = all.filter((p) => p.piece === now), path = own.length ? own : all;
  if (path.length === 0) return { t, piece: 0, x: W / 2, y: H * 0.42, shift: 0 };
  const i = path.findIndex((p) => p.t >= t);
  if (i === 0) return path[0];
  if (i < 0) return path[path.length - 1];
  const a = path[i - 1], b = path[i], k = (t - a.t) / (b.t - a.t), mix = (p: number, q: number) => p + (q - p) * k;
  return { t, piece: now, x: mix(a.x, b.x), y: mix(a.y, b.y), shift: mix(a.shift, b.shift) };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The window that shows the video, and the video's size and place inside it. `card` goes from 0 to 1. */
export function videoPlace(p: PathPoint, card: number, zoom: number) {
  const s = PANEL.scale;
  const box = { x: mix(0, PANEL.x, card), y: mix(0, PANEL.y, card), w: mix(W, PANEL.w, card), h: mix(H, PANEL.h, card) };
  // Zooming keeps the caption line still, so the face never grows down into the captions.
  const full = { x: p.x * (1 - zoom), y: (CAPTION.top + p.shift) * (1 - zoom) - p.shift };
  const small = { x: clamp(PANEL.w / 2 - s * p.x, PANEL.w - s * W, 0), y: clamp(PANEL.h * 0.42 - s * p.y, PANEL.h - s * H, 0) };
  return { box, scale: mix(zoom, s, card), x: mix(full.x, small.x, card), y: mix(full.y, small.y, card), radius: 30 * card };
}
