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

export function mockPlan(words: Word[]): Plan {
  const from = words.findIndex((w) => w.start > 3) + 1 || 1;
  return { hook: { show: "offer", fromWord: 1, toWord: 1 }, removeWeakTakes: [], productCards: [{ photo: 1, fromWord: from, toWord: Math.min(words.length, from + 5) }],
    zooms: [{ fromWord: words.length, toWord: words.length }], highlightWords: [Math.min(5, words.length)], callToAction: "DM us to order", reason: "Sample plan." };
}
