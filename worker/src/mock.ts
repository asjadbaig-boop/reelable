// Sample AI answers for MOCK_AI=true. Free, always the same.
import type { Analysis, Plan } from "../../shared/plan.ts";
import type { Caption } from "./captions.ts";
import type { Word } from "./transcript.ts";

/** They say so themselves, so nobody takes them for the real captions of the video. */
const SAMPLE = ["Sample caption only", "Not your real words"].map((t) => t.split(" "));
export function mockEnglish(words: Word[]): Caption[] {
  const out: Caption[] = [];
  for (let at = 0; at < words.length;) {
    const doubt = out.length === 2, text = SAMPLE[out.length % 2].slice(0, words.length - at);
    out.push({ from: at + 1, to: at += text.length, english: text.join(" "), spokenInEnglish: true, heard: "", sure: doubt ? 0.5 : 0.95, note: doubt ? "sample of a doubtful place" : "" });
  }
  return out;
}

export const mockAnalysis = (words: Word[], photos: number): Analysis => ({
  summary: "Sample analysis.", hook: { fromWord: 1, toWord: 3, reason: "sample" },
  weakTakes: [{ fromWord: 1, toWord: 1, kind: "weak", reason: "sample", sure: 0.4 }],
  productVisible: [], highlightWords: [Math.min(6, words.length)],
  photos: Array.from({ length: photos }, (_, i) => ({ photo: i + 1, description: "sample" })), concerns: [],
});

export function mockPlan(words: Word[], photos: number): Plan {
  const n = words.length, at = (t: number) => Math.max(1, words.findIndex((w) => w.start > t) + 1), from = at(3.2);
  // Large words are one whole phrase.
  const first = Math.max(0, words.findIndex((w, i) => w.start > 9.5 && w.phrase !== words[i - 1]?.phrase)), hero = { fromWord: first + 1, toWord: words.findLastIndex((w) => w.phrase === words[first].phrase) + 1 };
  return { hook: { show: "offer", fromWord: 1, toWord: 1, kickerFrom: 0, kickerTo: 0 }, removeWeakTakes: [],
    showcases: photos ? [{ photo: 1, fromWord: from, toWord: Math.min(n, from + 6), priceAtWord: Math.min(n, from + 2), offerAtWord: Math.min(n, from + 3) }] : [],
    offerStrips: [], heroWords: [{ ...hero, icon: "place" }],
    zooms: [{ fromWord: n, toWord: n, kind: "punch" }], highlightWords: [Math.min(6, n)], callToAction: "Visit our shop today", reason: "Sample plan." };
}
