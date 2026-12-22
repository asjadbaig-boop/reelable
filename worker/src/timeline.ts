// Turns the plan (word numbers) into times, and refuses plans that break the rules.
import type { Brand, Plan } from "../../shared/plan.ts";
import { HOOK_SECONDS } from "./layout.ts";
import type { Range } from "./ranges.ts";
import type { Word } from "./transcript.ts";

export type Timeline = {
  hook: { text: string; end: number } | null;
  cards: { photo: number; start: number; end: number }[];
  zooms: Range[];
};
export type Scene = { words: Word[]; photos: number; brand: Brand; seconds: number; productVisible: Range[]; joins: number[] };

export function makeTimeline(plan: Plan, s: Scene): { timeline: Timeline; problems: string[] } {
  const problems: string[] = [], n = s.words.length;
  const good = (what: string, r: { fromWord: number; toWord: number }) => {
    if (r.fromWord >= 1 && r.toWord <= n && r.fromWord <= r.toWord) return true;
    problems.push(`${what}: words ${r.fromWord}-${r.toWord} do not exist or are in the wrong order (there are ${n}).`);
    return false;
  };
  let text = "";
  if (plan.hook.show === "quote") {
    if (good("hook", plan.hook)) {
      if (plan.hook.toWord - plan.hook.fromWord > 5) problems.push("hook: a quote can have at most 6 words.");
      text = s.words.slice(plan.hook.fromWord - 1, plan.hook.toWord).map((w) => w.text).filter(Boolean).join(" ");
    }
  } else text = s.brand[plan.hook.show];
  // An empty field is simply hidden, also after the owner clears it later.
  const hook = text ? { text, end: Math.min(HOOK_SECONDS, s.seconds) } : null;

  const cards: Timeline["cards"] = [];
  for (const [i, c] of plan.productCards.entries()) {
    const name = `product card ${i + 1}`;
    if (c.photo > s.photos) { problems.push(`${name}: photo ${c.photo} does not exist (there are ${s.photos}).`); continue; }
    if (!good(name, c)) continue;
    const start = Math.max(s.words[c.fromWord - 1].start - 0.1, hook ? hook.end + 0.1 : 0);
    const end = Math.min(s.seconds, Math.max(s.words[c.toWord - 1].end + 0.25, start + 2));
    if (end - start < 1.7) problems.push(`${name}: too close to the end of the hook or of the video, choose other words.`);
    if (end - start > 5) problems.push(`${name}: ${(end - start).toFixed(1)} s is too long, the limit is 5 s.`);
    const seen = s.productVisible.find((v) => start < v.end && v.start < end);
    if (seen) problems.push(`${name}: the product is visible in the video itself at ${seen.start.toFixed(1)}-${seen.end.toFixed(1)} s, so the card (${start.toFixed(1)}-${end.toFixed(1)} s) must not be there.`);
    const last = cards.at(-1);
    if (last && start < last.end + 0.8) problems.push(`${name}: starts less than 0.8 s after the card before it.`);
    cards.push({ photo: c.photo, start, end });
  }
  if (s.photos > 0 && plan.productCards.length === 0) problems.push("At least one product card is needed.");
  if (plan.productCards.length > 3) problems.push("At most 3 product cards.");

  // A zoom fills the whole piece between two joins, so it ends unseen at a cut.
  const edges = [0, ...s.joins, s.seconds];
  const zooms: Range[] = [];
  for (const [i, z] of plan.zooms.entries()) {
    if (!good(`zoom ${i + 1}`, z)) continue;
    const at = s.words[z.fromWord - 1].start, k = edges.findLastIndex((e) => e <= at + 0.02);
    const r = { start: edges[k], end: edges[k + 1] ?? s.seconds };
    if (r.end - r.start >= 0.8 && !zooms.some((q) => q.start === r.start)) zooms.push(r);
  }
  for (const h of plan.highlightWords) if (h > n) problems.push(`highlightWords: word ${h} does not exist.`);
  return { timeline: { hook, cards, zooms }, problems };
}

/** After cutting, words get new numbers. `order[i]` is the old number of new word i + 1. */
export function renumber(plan: Plan, order: number[]): Plan {
  const range = <T extends { fromWord: number; toWord: number }>(r: T): T | null => {
    const left = order.flatMap((old, i) => old >= r.fromWord && old <= r.toWord ? [i + 1] : []);
    return left.length ? { ...r, fromWord: left[0], toWord: left[left.length - 1] } : null;
  };
  const some = <T extends { fromWord: number; toWord: number }>(a: T[]) => a.map(range).filter((x) => x !== null);
  return { ...plan, hook: range(plan.hook) ?? { ...plan.hook, fromWord: 1, toWord: 1 },
    productCards: some(plan.productCards), zooms: some(plan.zooms),
    highlightWords: plan.highlightWords.flatMap((h) => { const i = order.indexOf(h); return i < 0 ? [] : [i + 1]; }) };
}
