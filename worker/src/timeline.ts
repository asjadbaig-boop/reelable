// Turns the plan (word numbers) into times, and refuses plans that break the rules.
import type { Brand, Plan } from "../../shared/plan.ts";
import { HOOK_SECONDS, type Zoom } from "./layout.ts";
import type { Range } from "./ranges.ts";
import type { Word } from "./transcript.ts";

export type Timeline = {
  hook: { kind: "offer" | "price" | "quote"; text: string; kicker: string; end: number } | null;
  showcases: { photo: number; start: number; end: number; price: number; offer: number }[];
  strips: { start: number; end: number; show: "price" | "offer" | "both" }[];
  heroes: { start: number; end: number; icon: "place" | "star" | "none"; words: Word[]; from: number; to: number }[];
  zooms: Zoom[];
};
export type Scene = { words: Word[]; photos: number; brand: Brand; seconds: number; productVisible: Range[]; joins: number[];
  /** The template opens the reel with something of its own, so the first seconds are taken also without a title. */
  opening?: boolean };
type Span = { fromWord: number; toWord: number };

export function makeTimeline(plan: Plan, s: Scene): { timeline: Timeline; problems: string[] } {
  const problems: string[] = [], n = s.words.length;
  const good = (what: string, r: Span) => {
    if (r.fromWord >= 1 && r.toWord <= n && r.fromWord <= r.toWord) return true;
    problems.push(`${what}: words ${r.fromWord}-${r.toWord} do not exist or are in the wrong order (there are ${n}).`);
    return false;
  };
  const said = (from: number, to: number) => s.words.slice(from - 1, to).map((w) => w.text).filter(Boolean).join(" ");
  const fmt = (v: number) => v.toFixed(1);

  let text = "", kicker = "";
  const h = plan.hook;
  if (h.show === "quote") {
    if (good("hook", h)) {
      if (h.toWord - h.fromWord > 5) problems.push("hook: a quote can have at most 6 words.");
      text = said(h.fromWord, h.toWord);
    }
  } else text = s.brand[h.show];
  if (h.kickerFrom > 0 && good("hook kicker", { fromWord: h.kickerFrom, toWord: h.kickerTo })) {
    if (h.kickerTo - h.kickerFrom > 3) problems.push("hook kicker: at most 4 words.");
    if (s.words[h.kickerFrom - 1].start < HOOK_SECONDS) problems.push("hook kicker: these words are in the caption at the same time, choose words said later.");
    kicker = said(h.kickerFrom, h.kickerTo);
  }
  // An empty field is simply hidden, also after the owner clears it later.
  const hook = text ? { kind: h.show, text, kicker, end: Math.min(HOOK_SECONDS, s.seconds) } : null;
  const free = hook || s.opening ? HOOK_SECONDS + 0.1 : 0;

  /** Everything that needs its own place on the screen. Two may never be there together. */
  const used: { name: string; start: number; end: number }[] = [];
  const place = (name: string, start: number, end: number, gap: number, coversProduct: boolean) => {
    const seen = coversProduct && s.productVisible.find((v) => Math.min(end, v.end) - Math.max(start, v.start) > 0.25);
    if (seen) problems.push(`${name}: the product is visible in the video itself at ${fmt(seen.start)}-${fmt(seen.end)} s, so ${fmt(start)}-${fmt(end)} s is not free.`);
    const other = used.find((u) => start < u.end + gap && u.start < end + gap);
    if (other) problems.push(`${name} (${fmt(start)}-${fmt(end)} s) is too close to ${other.name} (${fmt(other.start)}-${fmt(other.end)} s).`);
    used.push({ name, start, end });
  };

  const showcases: Timeline["showcases"] = [];
  for (const [i, c] of plan.showcases.entries()) {
    const name = `showcase ${i + 1}`;
    if (c.photo > s.photos) { problems.push(`${name}: photo ${c.photo} does not exist (there are ${s.photos}).`); continue; }
    if (!good(name, c)) continue;
    const start = Math.max(s.words[c.fromWord - 1].start - 0.15, free);
    const end = Math.min(s.seconds, Math.max(s.words[c.toWord - 1].end + 0.25, start + 2.4));
    if (end - start < 2.2) problems.push(`${name}: too close to the end of the hook or of the video, choose other words.`);
    // The end card shows the same things, so there has to be some video in between.
    if (s.seconds >= 12 && end > s.seconds - 2.5) problems.push(`${name}: ends at ${fmt(end)} s, it must end before ${fmt(s.seconds - 2.5)} s because the end card follows.`);
    if (end - start > 7) problems.push(`${name}: ${fmt(end - start)} s is too long, the limit is 7 s.`);
    // Price and offer come in on their word, but never before the product has landed, and stay readable.
    const at = (word: number, soonest: number) => Math.min(end - 1.2, Math.max(s.words[Math.min(n, Math.max(1, word)) - 1].start, soonest));
    const price = at(c.priceAtWord, start + 0.7), offer = Math.max(at(c.offerAtWord, start + 1.05), Math.min(end - 1, price + 0.3));
    place(name, start, end, 0.6, true);
    showcases.push({ photo: c.photo, start, end, price, offer });
  }
  const strips: Timeline["strips"] = [];
  for (const [i, c] of plan.offerStrips.entries()) {
    const name = `offer strip ${i + 1}`;
    if (!good(name, c)) continue;
    const start = Math.max(s.words[c.fromWord - 1].start - 0.05, free), end = Math.min(s.seconds, Math.max(s.words[c.toWord - 1].end + 0.2, start + 1.8));
    if (end - start < 1.6 || end - start > 5) problems.push(`${name}: must last 1.8 to 5 s, not ${fmt(end - start)} s.`);
    place(name, start, end, 0.4, true);
    strips.push({ start, end, show: c.show });
  }
  const heroes: Timeline["heroes"] = [];
  for (const [i, c] of plan.heroWords.entries()) {
    const name = `hero words ${i + 1}`;
    if (!good(name, c)) continue;
    if (c.toWord - c.fromWord > 4) problems.push(`${name}: at most 5 words.`);
    // Stays a little longer than the words, so it can be read. The next caption runs below it.
    const start = s.words[c.fromWord - 1].start - 0.05, end = Math.min(s.seconds, s.words[c.toWord - 1].end + 0.6);
    if (start < free) problems.push(`${name}: is during the hook.`);
    if (end - start < 0.7) problems.push(`${name}: only ${fmt(end - start)} s, too short to read large.`);
    place(name, start, end, 0, false);
    heroes.push({ start, end, icon: c.icon, words: s.words.slice(c.fromWord - 1, c.toWord), from: c.fromWord, to: c.toWord });
  }
  if (s.photos > 0 && plan.showcases.length === 0) problems.push("At least one showcase is needed.");
  if (plan.showcases.length > 3) problems.push("At most 3 showcases.");
  if (plan.offerStrips.length > 2) problems.push("At most 2 offer strips.");
  if (plan.heroWords.length > 4) problems.push("At most 4 hero words.");

  const zooms: Zoom[] = [];
  for (const [i, z] of plan.zooms.entries()) {
    if (!good(`zoom ${i + 1}`, z)) continue;
    const start = s.words[z.fromWord - 1].start - 0.04;
    let end = Math.max(s.words[z.toWord - 1].end + 0.1, start + 0.7);
    // End at a cut when one is near: there the change is not seen.
    const join = [...s.joins, s.seconds].find((j) => j > start + 0.5 && j <= end + 0.8), hard = join !== undefined;
    if (hard) end = join;
    end = Math.min(end, s.seconds);
    if (showcases.some((c) => start < c.end && c.start < end) || zooms.some((q) => start < q.end + 0.4 && q.start < end + 0.4)) continue;
    zooms.push({ start, end, kind: z.kind, hard });
  }
  for (const w of plan.highlightWords) if (w > n) problems.push(`highlightWords: word ${w} does not exist.`);
  return { timeline: { hook, showcases, strips, heroes, zooms: zooms.sort((a, b) => a.start - b.start) }, problems };
}

/**
 * Leaves out what does not fit, instead of refusing the whole plan. Needed when the owner adds or clears a price or offer later:
 * then the hook can appear and get in the way of something else. A fresh plan from the AI is judged by `makeTimeline` alone.
 */
export function fitPlan(plan: Plan, s: Scene): { plan: Plan; timeline: Timeline; problems: string[]; leftOut: string[] } {
  const bad = (p: Plan) => makeTimeline(p, s).problems.filter((x) => !x.startsWith("At least one showcase"));
  const leftOut: string[] = [];
  let problems = bad(plan);
  while (problems.length) {
    const without = <K extends "heroWords" | "offerStrips" | "showcases" | "zooms">(key: K, name: string) =>
      plan[key].map((_, i) => ({ name, plan: { ...plan, [key]: (plan[key] as unknown[]).toSpliced(i, 1) } as Plan }));
    const tries = [{ name: "the small line above the title", plan: { ...plan, hook: { ...plan.hook, kickerFrom: 0, kickerTo: 0 } } },
      ...without("zooms", "a zoom"), ...without("heroWords", "large words"), ...without("offerStrips", "an offer strip"), ...without("showcases", "a product scene")]
      .map((t) => ({ ...t, problems: bad(t.plan) })).sort((a, b) => a.problems.length - b.problems.length);
    if (tries[0].problems.length >= problems.length) break;
    leftOut.push(tries[0].name); ({ plan, problems } = tries[0]);
  }
  return { plan, timeline: makeTimeline(plan, s).timeline, problems, leftOut };
}

/** Stretches of at least 2.4 s without the hook, without the product in the picture and without what is in `used`. `tail`: seconds at the end that stay free. */
export function freePlaces({ words, seconds, productVisible }: Pick<Scene, "words" | "seconds" | "productVisible">, tail = 2.5, used: Range[] = []) {
  const busy = [{ start: 0, end: 2.4 }, ...productVisible, { start: seconds - tail, end: seconds }, ...used], out: { from: number; to: number; start: number; end: number }[] = [];
  words.forEach((w, i) => {
    if (busy.some((b) => w.start - 0.15 < b.end && b.start < w.end + 0.25)) return;
    const l = out.at(-1);
    if (l && l.to === i) { l.to = i + 1; l.end = w.end; } else out.push({ from: i + 1, to: i + 1, start: w.start, end: w.end });
  });
  return out.filter((p) => p.end - p.start >= 2.4);
}

/** Words from number `from` on that last about `long` seconds, but none after number `to`. */
export function lasting(words: Word[], from: number, to: number, long: number): Span {
  let b = from; while (b < to && words[b].end - words[from - 1].start < long) b++;
  return { fromWord: from, toWord: b };
}
/** The first word of a free place that is said after `t`, as long as 3 seconds of the place are left. */
export function firstAfter(words: Word[], place: { from: number; to: number; end: number }, t: number): number {
  let a = place.from; while (a < place.to && words[a].start <= t && place.end - words[a].start > 3) a++;
  return a;
}
/** The product scene by our own rules: about 4 seconds in the free place nearest to the middle of the video. */
export function usualScene(s: Pick<Scene, "words" | "seconds" | "productVisible">): Plan["showcases"][number] | null {
  const middle = s.seconds / 2, far = (p: Range) => Math.abs((p.start + p.end) / 2 - middle), best = freePlaces(s).sort((a, b) => far(a) - far(b))[0];
  if (!best) return null;
  const w = lasting(s.words, firstAfter(s.words, best, middle - 2.2), best.to, 4.2), step = (w.toWord - w.fromWord) / 4;
  return { photo: 1, ...w, priceAtWord: Math.round(w.fromWord + step), offerAtWord: Math.round(w.fromWord + step * 2) };
}

/** Moves product scenes and offer strips to the nearest place where they are allowed, and gives them a good length. So a plan with a small slip needs no second try, which would cost money and time.
 *  When the photos of the owner were left out, for example because they show something else, one scene is put back: the owner is warned, but decides. */
export function mendPlan(plan: Plan, s: Scene): Plan {
  const n = s.words.length, inside = (w: number) => Math.min(n, Math.max(1, w)), used: Range[] = [];
  /** `near`: only to a place that shares some of its words. */
  const move = <T extends Span>(c: T, least: number, most: number, tail: number, gap: number, near = false): T | null => {
    const from = s.words[inside(c.fromWord) - 1], to = s.words[Math.max(inside(c.toWord), inside(c.fromWord)) - 1];
    const places = freePlaces(s, tail, used).map((p) => ({ ...p, shared: Math.min(p.end, to.end) - Math.max(p.start, from.start) })).sort((a, b) => b.shared - a.shared), p = places[0];
    if (!p || (near && p.shared <= 0)) return null;
    let a = Math.min(p.to, Math.max(p.from, inside(c.fromWord))), b = Math.max(a, Math.min(p.to, inside(c.toWord)));
    const long = () => s.words[b - 1].end - s.words[a - 1].start + 0.4;
    while (long() < least && (b < p.to || a > p.from)) if (b < p.to) b++; else a--;
    while (long() > most && b > a) b--;
    used.push({ start: s.words[a - 1].start - 0.15 - gap, end: s.words[b - 1].end + 0.25 + gap });
    return { ...c, fromWord: a, toWord: b };
  };
  const wanted = plan.showcases.filter((c) => c.photo <= s.photos).slice(0, 3), usual = s.photos && !wanted.length ? usualScene(s) : null;
  const showcases = (usual ? [usual] : wanted).flatMap((c) => {
    const m = move(c, 2.8, 6.4, s.seconds >= 12 ? 2.5 : 0, 0.6);
    if (!m) return [];
    const at = (word: number, share: number) => word >= m.fromWord && word <= m.toWord ? word : Math.round(m.fromWord + (m.toWord - m.fromWord) * share);
    return [{ ...m, priceAtWord: at(c.priceAtWord, 0.25), offerAtWord: at(c.offerAtWord, 0.5) }];
  });
  // A strip that has lost its place goes. Only when none is left, one may move further away.
  const strips = plan.offerStrips.slice(0, 2), close = strips.flatMap((c) => move(c, 2.2, 4.6, 0, 0.4, true) ?? []);
  return { ...plan, showcases, offerStrips: close.length ? close : strips.slice(-1).flatMap((c) => move(c, 2.2, 4.6, 0, 0.4) ?? []) };
}

/** Changes every word number in a plan. 0 means "none" and stays. */
const numbers = (plan: Plan, to: (word: number) => number): Plan => {
  const one = (w: number) => w ? to(w) : 0, span = <T extends Span>(r: T) => ({ ...r, fromWord: one(r.fromWord), toWord: one(r.toWord) });
  return { ...plan, hook: { ...span(plan.hook), kickerFrom: one(plan.hook.kickerFrom), kickerTo: one(plan.hook.kickerTo) },
    showcases: plan.showcases.map((c) => ({ ...span(c), priceAtWord: one(c.priceAtWord), offerAtWord: one(c.offerAtWord) })),
    offerStrips: plan.offerStrips.map(span), heroWords: plan.heroWords.map(span), zooms: plan.zooms.map(span), highlightWords: plan.highlightWords.map(one) };
};
/** The other way round than `renumber`: back to the numbers before the cut. */
export const oldNumbers = (plan: Plan, order: number[]): Plan => numbers(plan, (w) => order[w - 1]);

/** After cutting, words get new numbers. `order[i]` is the old number of new word i + 1. */
export function renumber(plan: Plan, order: number[]): Plan {
  const range = <T extends Span>(r: T): T | null => {
    const left = order.flatMap((old, i) => old >= r.fromWord && old <= r.toWord ? [i + 1] : []);
    return left.length ? { ...r, fromWord: left[0], toWord: left[left.length - 1] } : null;
  };
  /** The word itself, or the next one that is still there. */
  const one = (w: number) => { const i = order.findIndex((o) => o >= w); return i < 0 ? order.length : i + 1; };
  const some = <T extends Span>(a: T[]) => a.map(range).filter((x) => x !== null);
  const k = plan.hook.kickerFrom > 0 ? range({ fromWord: plan.hook.kickerFrom, toWord: plan.hook.kickerTo }) : null;
  return { ...plan, hook: { ...(range(plan.hook) ?? { ...plan.hook, fromWord: 1, toWord: 1 }), kickerFrom: k?.fromWord ?? 0, kickerTo: k?.toWord ?? 0 },
    showcases: some(plan.showcases).map((c) => ({ ...c, priceAtWord: one(c.priceAtWord), offerAtWord: one(c.offerAtWord) })),
    offerStrips: some(plan.offerStrips), heroWords: some(plan.heroWords), zooms: some(plan.zooms),
    highlightWords: plan.highlightWords.flatMap((h) => { const i = order.indexOf(h); return i < 0 ? [] : [i + 1]; }) };
}
