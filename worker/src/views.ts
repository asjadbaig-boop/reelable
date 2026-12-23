// How a reel is staged in each template: where the video stands at every moment, and which graphics stand beside it.
// The plan of the AI is the same for all templates, so changing the template never needs an AI.
// The rule for all of them: graphics stand next to the video and never on it. So nothing can cover a face or a product.
import type { Page, Word } from "../../shared/pages.ts";
import type { Brand } from "../../shared/plan.ts";
import type { Template } from "../../shared/reels.ts";
import type { FacePoint } from "./face.ts";
import { H, usualFace, W, windowIn, type Box, type View, type Zoom } from "./layout.ts";
import type { Range } from "./ranges.ts";
import type { Timeline } from "./timeline.ts";

/** Something beside the video. `box` is the most room it ever takes. */
export type Act = Range & { box: Box } & (
  /** The title of the first seconds. */
  | { kind: "title"; text: string; kicker: string }
  /** Shop intro: logo and name, large at the start, small above the picture after that. */
  | { kind: "name" } | { kind: "head" }
  | { kind: "product"; photo: number; close: boolean }
  /** Price and offer with the second in which each comes in. Null: not shown. `turns`: when the two change places. */
  | { kind: "deal"; price: number | null; offer: number | null; turns: number[] }
  /** A few spoken words, large, instead of the caption. */
  | { kind: "words"; words: Word[]; icon: Timeline["heroes"][number]["icon"] });

export type Story = { seconds: number; timeline: Timeline; pages: Page[]; productVisible: Range[]; faces: FacePoint[]; brand: Brand; photos: number; logo: boolean };
export type Staging = { views: View[]; acts: Act[]; zooms: Zoom[] };

/** The end card: how long it is, how long the last picture still stands below it, and the second in which each part comes in. The sounds use the same times. */
export const END = {
  new_arrival: { seconds: 4, over: 0.45, logo: 0.3, product: 0.3, price: 0.75, offer: 1.05, details: 1.3, call: 1.55 },
  offer: { seconds: 3.8, over: 0, logo: 0.05, product: 0.05, price: 0.35, offer: 0.7, details: 1, call: 1.2 },
  shop_intro: { seconds: 5, over: 0.9, logo: 0.5, product: 1, price: 0, offer: 0, details: 1.3, call: 1.8 },
} satisfies Record<Template, object>;

/** Moving to another window takes `move` seconds and starts `lead` seconds before the graphics are due. They come in `late` seconds after that, when their place is free. */
export const PACE = { new_arrival: { move: 0.6, lead: 0.3, late: 0.1 }, offer: { move: 0, lead: 0, late: 0 }, shop_intro: { move: 1, lead: 0.6, late: 0.25 } } satisfies Record<Template, object>;

/** The places in each template. Everything with letters keeps clear of Instagram's own buttons, see SAFE in layout.ts. */
export const PLACES = {
  new_arrival: { card: { x: 60, y: 130, w: 960, h: 910 }, text: { x: 150, y: 1078, w: 780, h: 300 }, product: { x: 60, y: 190, w: 690, h: 850 }, bubble: { x: 780, y: 236, w: 240, h: 360 }, logo: { x: 780, y: 636, w: 240, h: 150 } },
  offer: { top: { x: 40, y: 44, w: 1000, h: 916 }, text: { x: 150, y: 1028, w: 780, h: 332 }, product: { x: 90, y: 80, w: 900, h: 850 } },
  shop_intro: { name: { x: 150, y: 206, w: 780, h: 330 }, open: { x: 150, y: 572, w: 780, h: 792 }, head: { x: 150, y: 206, w: 780, h: 124 }, arch: { x: 100, y: 366, w: 880, h: 998 }, wide: { x: 78, y: 78, w: 924, h: 1286 },
    short: { x: 100, y: 366, w: 880, h: 754 }, text: { x: 150, y: 1150, w: 780, h: 228 }, picture: { x: 66, y: 366, w: 540, h: 750 }, side: { x: 654, y: 460, w: 366, h: 610 } },
} satisfies Record<Template, Record<string, Box>>;

const FULL = { kind: "full", box: { x: 0, y: 0, w: W, h: H }, scale: 1, round: [0, 0], most: 9 } satisfies Partial<View>;

/** What the plan asks for, in the order of time. */
type Call = Range & { what: "title" | "product" | "deal" | "words"; n: number };
function calls({ timeline: t, brand }: Story): Call[] {
  const all = (what: Call["what"], list: Range[]): Call[] => list.map((r, n) => ({ what, n, start: r.start, end: r.end }));
  return [...all("title", t.hook ? [{ start: 0, end: t.hook.end }] : []), ...all("product", t.showcases),
    ...all("deal", t.strips).filter((c) => (t.strips[c.n].show !== "offer" && brand.price) || (t.strips[c.n].show !== "price" && brand.offer)),
    ...all("words", t.heroes).filter((c) => t.heroes[c.n].words.some((w) => w.text))].sort((a, b) => a.start - b.start);
}
/**
 * Where a gap is too short to be worth a change, what is there stays a little longer, but not until the last moment:
 * the video needs `lead` seconds to make room for the next graphic. For that a title may even go a moment earlier than planned.
 */
const closed = (all: Call[], seconds: number, least: number, lead: number): Call[] => all.map((c, i) => {
  const next = all[i + 1]?.start ?? seconds;
  return next - c.end >= least ? c : { ...c, end: Math.max(c.what === "title" ? c.end - 0.2 : c.end, i + 1 < all.length ? next - lead : next) };
});
/** Seconds of a time in which the product is held up in the video itself. */
const held = (s: Story, r: Range) => s.productVisible.reduce((n, v) => n + Math.max(0, Math.min(v.end, r.end) - Math.max(v.start, r.start)), 0);

/** The graphics of a call. */
function actsOf(c: Call, s: Story, box: { text: Box; product: Box }): Act[] {
  const { hook, showcases, strips, heroes } = s.timeline, time = { start: c.start, end: c.end }, { price, offer } = s.brand;
  if (c.what === "title") return [{ kind: "title", ...time, box: box.text, text: hook!.text, kicker: hook!.kicker }];
  if (c.what === "words") return [{ kind: "words", ...time, box: box.text, words: heroes[c.n].words, icon: heroes[c.n].icon }];
  if (c.what === "deal") {
    const { show } = strips[c.n], first = c.start + 0.1;
    return [{ kind: "deal", ...time, box: box.text, price: price && show !== "offer" ? first : null, offer: offer && show !== "price" ? first + (price && show === "both" ? 0.35 : 0) : null, turns: [] }];
  }
  const scene = showcases[c.n];
  return [{ kind: "product", ...time, box: box.product, photo: scene.photo, close: false },
    ...(price || offer ? [{ kind: "deal" as const, ...time, box: box.text, price: price ? scene.price : null, offer: offer ? scene.offer : null, turns: [] }] : [])];
}

/** Clean and modern: the video fills the screen, and a light stage opens around it for the title, the product and the price. */
function newArrival(s: Story): Staging {
  const at = PLACES.new_arrival, face = usualFace(s.faces), views: View[] = [], acts: Act[] = [], { move, lead } = PACE.new_arrival;
  let now = 0;
  const full = (to: number) => { if (to > now + 0.01) views.push({ ...FULL, start: now, end: to, move, drift: [1, 1] }); };
  for (const c of closed(calls(s), s.seconds, 1.5, lead)) {
    const start = Math.max(now, c.start - lead), scene = c.what === "product";
    full(start); now = c.end;
    views.push({ start, end: c.end, kind: "window", ...windowIn(scene ? at.bubble : at.card, face, !scene && held(s, c) > 0.3 ? "whole" : "usual"), round: scene ? [120, 120] : [52, 52], move, drift: [1, 1.04] });
    acts.push(...actsOf(c, s, at));
  }
  full(s.seconds);
  return { views, acts, zooms: s.timeline.zooms };
}

/** Bold and fast: hard cuts every one to three seconds, the picture on top, price and offer always large below it. */
function offer(s: Story): Staging {
  const at = PLACES.offer, face = usualFace(s.faces), views: View[] = [], acts: Act[] = [], panel: boolean[] = [], any = !!(s.brand.price || s.brand.offer);
  let speaking = 0, holding = 0;
  /** Cuts only where a new line of captions starts, so no word is torn apart. */
  const shots = (r: Range) => { const cuts = [r.start]; for (const p of s.pages) if (p.start > cuts.at(-1)! + 1.3 && p.start < r.end - 1.1) cuts.push(p.start); return cuts.map((start, i) => ({ start, end: cuts[i + 1] ?? r.end })); };
  const show = (r: Range, view: Pick<View, "kind" | "box" | "scale" | "most">, free: boolean, drift: View["drift"] = [1, 1.05]) => {
    views.push({ ...r, ...view, round: view.kind === "full" ? [0, 0] : [30, 30], move: 0, drift }); panel.push(free);
  };
  const window = (r: Range, free: boolean) => show(r, { kind: "window", ...windowIn(at.top, face, held(s, r) > 0.3 ? "whole" : speaking++ % 2 ? "closer" : "usual") }, free);
  const talk = (r: Range) => { for (const b of r.end - r.start > 0.01 ? shots(r) : []) {
    // The product is held up: the whole screen for it, and in every second shot the whole picture with the price below.
    if (any && !(held(s, b) > (b.end - b.start) * 0.4 && holding++ % 2 === 0)) window(b, true); else show(b, FULL, false, speaking++ % 2 ? [1.1, 1.14] : [1, 1.05]);
  } };
  let now = 0;
  for (const c of closed(calls(s).filter((x) => x.what !== "deal"), s.seconds, 1.2, PACE.offer.lead)) {
    talk({ start: now, end: c.start }); now = c.end;
    if (c.what === "product") {
      // Every photo gets its turn. With only one, it comes closer at the second cut.
      for (const [i, b] of shots(c).entries()) {
        show(b, { kind: "none", box: at.product, scale: 1, most: 1 }, true);
        acts.push({ kind: "product", ...b, box: at.product, photo: (s.timeline.showcases[c.n].photo - 1 + i) % s.photos + 1, close: s.photos === 1 && i % 2 === 1 });
      }
    } else { window(c, false); acts.push(...actsOf(c, s, at)); }
  }
  talk({ start: now, end: s.seconds });
  // Price and offer stay as long as nothing else needs their place. At every cut the other one is the big one.
  for (const [i, v] of views.entries()) {
    if (!panel[i]) continue;
    const last = acts.at(-1);
    if (panel[i - 1] && last?.kind === "deal") { last.end = v.end; last.turns.push(v.start); }
    else acts.push({ kind: "deal", start: v.start, end: v.end, box: at.text, price: s.brand.price ? v.start : null, offer: s.brand.offer ? v.start : null, turns: [] });
  }
  return { views, acts, zooms: [] };
}

/** Warm and calm: the picture hangs in an arch on paper, below the name of the shop. It opens wide only while a product is held up. */
function shopIntro(s: Story): Staging {
  const at = PLACES.shop_intro, face = usualFace(s.faces), views: View[] = [], acts: Act[] = [], least = 2.6, named = !!(s.brand.businessName || s.logo), { move, lead } = PACE.shop_intro, wide: View[] = [];
  const add = (r: Range, area: Box, how?: "whole") => {
    const window = windowIn(area, face, how);
    views.push({ start: r.start, end: r.end, kind: "window", ...window, round: area === at.wide ? [130, 20] : [window.box.w / 2, 20], move, slow: true, drift: views.length % 2 ? [1.06, 1] : [1, 1.06] });
    if (area === at.wide) wide.push(views.at(-1)!);
  };
  const [title] = calls(s).filter((c) => c.what === "title"), rest = closed(calls(s).filter((c) => c.what !== "title"), s.seconds, least, lead), first = rest[0]?.start ?? s.seconds;
  let now = 0;
  if (named || title) {
    now = first >= 3.4 + least ? 3.4 : rest.length ? first - lead : first;
    add({ start: 0, end: now }, at.open);
    acts.push(named ? { kind: "name", start: 0, end: now, box: at.name } : { kind: "title", start: 0, end: now, box: at.name, text: s.timeline.hook!.text, kicker: s.timeline.hook!.kicker });
  }
  /** Between the scenes: the arch, or the wide window for a product. Short bits join their longer neighbour, so it stays calm. */
  const between = (to: number) => {
    if (to - now < 0.01) return;
    let parts: (Range & { wide: boolean })[] = [], from = now;
    for (const v of s.productVisible) if (v.end > from && v.start < to) {
      const start = Math.max(from, v.start), end = Math.min(to, v.end);
      if (start > from) parts.push({ start: from, end: start, wide: false });
      parts.push({ start, end, wide: true }); from = end;
    }
    if (from < to) parts.push({ start: from, end: to, wide: false });
    const long = (p?: Range) => p ? p.end - p.start : 0;
    for (;;) {
      parts = parts.reduce<typeof parts>((all, p) => { const l = all.at(-1); if (l && l.wide === p.wide) l.end = p.end; else all.push({ ...p }); return all; }, []);
      const i = parts.reduce((k, p, j) => long(p) < long(parts[k]) ? j : k, 0);
      if (parts.length === 1 || long(parts[i]) >= least) break;
      parts[i].wide = long(parts[i - 1]) > long(parts[i + 1]) ? parts[i - 1].wide : parts[i + 1].wide;
    }
    for (const p of parts) add(p, p.wide ? at.wide : at.arch, p.wide ? "whole" : undefined);
  };
  for (const c of rest) {
    const start = Math.max(now, c.start - lead);
    between(start); now = c.end;
    add({ start, end: c.end }, c.what === "product" ? at.side : at.short, c.what !== "product" && held(s, c) > 0.3 ? "whole" : undefined);
    acts.push(...actsOf(c, s, { text: at.text, product: at.picture }));
  }
  between(s.seconds);
  // The name stays above the picture as long as there is paper to write on.
  if (named) for (const [i, v] of views.entries()) {
    if (i === 0 || wide.includes(v)) continue;
    const last = acts.at(-1);
    if (last?.kind === "head" && last.end === v.start) last.end = v.end; else acts.push({ kind: "head", start: v.start + 0.4, end: v.end, box: at.head });
  }
  return { views, acts, zooms: [] };
}

export function stage(template: Template, s: Story): Staging {
  const all = { new_arrival: newArrival, offer, shop_intro: shopIntro }[template](s), { over } = END[template];
  // What is there at the last word stays until the end card has covered it. Otherwise the picture would be empty for a moment.
  // Only the name of the shop goes, because the end card brings it back in nearly the same place.
  if (over) for (const a of all.acts) if (a.end > s.seconds - 0.01 && a.kind !== "name" && a.kind !== "head") a.end = s.seconds + over + 0.5;
  return all;
}
