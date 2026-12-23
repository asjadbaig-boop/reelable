// Where things go on the 1080x1920 picture. Used by the worker's checks and by Remotion.
import type { FacePoint } from "./face.ts";
import type { Range } from "./ranges.ts";

export const W = 1080, H = 1920;
/** Kept free for Instagram's own buttons and text. Instagram gives no official numbers for normal Reels. */
export const SAFE = { top: 236, bottom: 400, left: 48, right: 150 };
/** One line in the middle, at the same place in every template. */
export const CAPTION = { left: 150, right: 150, top: 1402, bottom: 1520 };
export const LOGO = { w: 176, h: 112 };
export const HOOK_SECONDS = 2.3;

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
/** The logo over the video is only there while it is clear of the face. It goes to the top corner where that is longer. `spans`: the times in which it may be there. */
export function logoPlace(heads: { t: number; box: Box }[], spans: Range[]): { corner: "left" | "right"; times: Range[] } {
  const [right, left] = (["right", "left"] as const).map((corner) => {
    const box = { x: (corner === "left" ? SAFE.left : W - SAFE.left - LOGO.w) - LOGO_AIR, y: SAFE.top - LOGO_AIR, w: LOGO.w + 2 * LOGO_AIR, h: LOGO.h + 2 * LOGO_AIR }, times: Range[] = [];
    for (const s of spans) {
      let start = s.start;
      const free = (end: number) => { if (end - start >= LOGO_LEAST) times.push({ start, end }); };
      // Faces are looked for a few times a second, so a little time on both sides belongs to each hit.
      for (const h of heads) if (h.t > s.start - 0.2 && h.t < s.end && touches(h.box, box)) { free(h.t - 0.2); start = Math.max(start, h.t + 0.2); }
      free(s.end);
    }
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

/** One way of showing the video, from `start` to `end`. "full": the whole screen. "window": inside `box`. "none": it is not to be seen, only heard. */
export type View = { start: number; end: number; kind: "full" | "window" | "none"; box: Box; scale: number;
  /** Radius of the corners at the top and at the bottom. */
  round: [number, number];
  /** So many seconds it takes to get here from the view before. 0 is a hard cut. `slow`: it starts softly too. */
  move: number; slow?: boolean;
  /** A slow push during the view: the size at its start and at its end. */
  drift: [number, number];
  /** No zoom goes further than this, so that the face stays inside its window. */
  most: number };
/** The window on the screen, and the size and place of the video inside it. */
export type Place = { box: Box; scale: number; x: number; y: number; round: [number, number] };
/** At this height of a window stands the middle of the face. */
const EYES = 0.47;

function inView(v: View, p: PathPoint, zooming: number, t: number): Place {
  const { box, round } = v, zoom = zooming * mix(...v.drift, clamp((t - v.start) / (v.end - v.start), 0, 1)) * (v.move ? 1 : 1 + 0.05 * Math.exp((v.start - t) / 0.07) * +(v.start > 0));
  if (v.kind === "full") {
    // Zoom towards the face, but never so far down that the chin reaches the captions.
    const limit = CAPTION.top + p.shift - 14, still = zoom > 1.001 ? Math.min(limit, Math.max(p.y, (p.chin * zoom - limit) / (zoom - 1))) : p.y;
    return { box, scale: zoom, x: p.x * (1 - zoom), y: still * (1 - zoom) - p.shift, round };
  }
  const s = v.scale * Math.min(zoom, v.most);
  return { box, scale: s, x: clamp(box.w / 2 - s * p.x, box.w - s * W, 0), y: clamp(box.h * EYES - s * p.y, box.h - s * H, 0), round };
}

/** 0 to 1: lands softly and never goes too far. */
export const glide = (t: number, seconds: number, slow = false) => { const k = t / seconds; return k <= 0 ? 0 : k >= 1.4 || (slow && k >= 1) ? 1 : slow ? k * k * (3 - 2 * k) : 1 - (1 + 7 * k) * Math.exp(-7 * k); };

/** Where the video stands at a moment, also on the way from one view to the next. Null: it is not to be seen. */
export function videoAt(o: { views: View[]; path: PathPoint[]; joins: number[]; zooms: Zoom[] }, t: number): Place | null {
  const i = Math.max(0, o.views.findLastIndex((v) => v.start <= t + 1e-6)), v = o.views[i], before = o.views[i - 1];
  if (v.kind === "none") return null;
  const p = pathAt(o.path, t, o.joins), zoom = zoomAt(o.zooms, t), to = inView(v, p, zoom, t), k = before && before.kind !== "none" && v.move ? glide(t - v.start, v.move, v.slow) : 1;
  if (k === 1) return to;
  const from = inView(before, p, zoom, t), m = (a: number, b: number) => mix(a, b, k);
  return { box: { x: m(from.box.x, to.box.x), y: m(from.box.y, to.box.y), w: m(from.box.w, to.box.w), h: m(from.box.h, to.box.h) },
    scale: m(from.scale, to.scale), x: m(from.x, to.x), y: m(from.y, to.y), round: [m(from.round[0], to.round[0]), m(from.round[1], to.round[1])] };
}

/** The part of the face that is to be seen on the finished picture. */
export function faceOnScreen(f: FacePoint, v: Place): Box {
  const b = face(f), x = v.box.x + v.x + b.x * v.scale, y = v.box.y + v.y + b.y * v.scale, l = Math.max(x, v.box.x), t = Math.max(y, v.box.y);
  return { x: l, y: t, w: Math.max(0, Math.min(x + b.w * v.scale, v.box.x + v.box.w) - l), h: Math.max(0, Math.min(y + b.h * v.scale, v.box.y + v.box.h) - t) };
}

type Size = { w: number; h: number };
/** How large the face usually is. Somewhat above the middle, because people lean in while they speak. */
export function usualFace(faces: FacePoint[]): Size {
  const most = (v: number[]) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) * 0.75)];
  return faces.length ? { w: most(faces.map((f) => (f.w ?? 0.4) * W)), h: most(faces.map((f) => (f.h ?? 0.4) * H)) } : { w: 0.4 * W, h: 0.4 * H };
}

/**
 * The largest window inside `area` that shows the whole face with air around it. A face that fills the picture makes the window narrower, it is never cut off.
 * `whole`: for moments in which the product is held up: at least two thirds of what the camera saw. `closer`: a tighter picture, for a change of size at a cut.
 */
export function windowIn(area: Box, face: Size, how: "usual" | "whole" | "closer" = "usual"): Pick<View, "box" | "scale" | "most"> {
  const all = Math.min(area.w / W, area.h / H), fill = Math.max(area.w / W, area.h / H), [aim, most] = how === "closer" ? [0.56, 0.93] : [0.42, 0.8];
  const least = how === "whole" ? Math.max(all, area.h / H / 0.67) : 9;
  const s = Math.max(all, Math.min(least, Math.min(Math.max(fill * (how === "closer" ? 1.14 : 1), Math.min(1, aim * area.h / face.h)), most * area.h / face.h, 0.92 * area.w / face.w)));
  const w = Math.min(area.w, W * s), h = Math.min(area.h, H * s);
  return { box: { x: area.x + (area.w - w) / 2, y: area.y + (area.h - h) / 2, w, h }, scale: s, most: Math.max(1, Math.min(0.95 * h / face.h, w / face.w) / s) };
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
