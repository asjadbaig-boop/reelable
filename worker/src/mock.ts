// Sample AI answers for MOCK_AI=true. Free, always the same.
import type { Analysis, Plan } from "../../shared/plan.ts";
import { lettersOf } from "./language.ts";
import type { Word } from "./transcript.ts";

export const mockHeard = (words: Word[]) => words.map((w, i) => ({ n: i + 1, heard: "", text: w.text,
  language: lettersOf(w.text) ?? "odia" as const, sure: i === 2 ? 0.5 : 0.95, note: i === 2 ? "sample doubt" : "" }));

export const mockAnalysis = (words: Word[], photos: number): Analysis => ({
  summary: "Sample analysis.", hook: { fromWord: 1, toWord: 3, reason: "sample" },
  weakTakes: [{ fromWord: 1, toWord: 1, kind: "weak", reason: "sample", sure: 0.4 }],
  productVisible: [], highlightWords: [Math.min(5, words.length)],
  photos: Array.from({ length: photos }, (_, i) => ({ photo: i + 1, description: "sample" })), concerns: [],
});

export function mockPlan(words: Word[], photos: number): Plan {
  const n = words.length, at = (t: number) => Math.max(1, words.findIndex((w) => w.start > t) + 1), from = at(3.2), hero = Math.min(n - 1, at(9.5));
  return { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [],
    showcases: photos ? [{ photo: 1, fromWord: from, toWord: Math.min(n, from + 6), priceAtWord: Math.min(n, from + 2), offerAtWord: Math.min(n, from + 3) }] : [],
    offerStrips: [], heroWords: [{ fromWord: hero, toWord: Math.min(n, hero + 2), icon: "place" }],
    zooms: [{ fromWord: n, toWord: n, kind: "punch" }], highlightWords: [Math.min(5, n)], callToAction: "Visit our shop today", reason: "Sample plan." };
}
