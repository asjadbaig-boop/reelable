// Groups words into the short lines shown on screen. Used by the worker and by Remotion.
import type { Word } from "./transcript.ts";

export type Page = { words: Word[]; start: number; end: number };

/** Letters as people see them: a Hindi or Odia letter with its signs counts as one. */
export const visibleLength = (text: string) =>
  [...new Intl.Segmenter("hi", { granularity: "grapheme" }).segment(text)].length;

export function makePages(words: Word[], o = { maxWords: 4, maxLetters: 20, maxGap: 0.45 }): Page[] {
  const groups: Word[][] = [];
  for (const w of words) {
    const g = groups.at(-1), last = g?.at(-1);
    const fits = g && last && g.length < o.maxWords && !w.afterPause && w.start - last.end <= o.maxGap
      && !/[.?!।]$/.test(last.text)
      && visibleLength([...g, w].map((x) => x.text).join(" ")) <= o.maxLetters;
    if (fits) g.push(w); else groups.push([w]);
  }
  return groups.map((g, i) => {
    const next = groups[i + 1]?.[0].start ?? Infinity;
    // Stay a moment after the last word, but never over the next line.
    return { words: g, start: g[0].start, end: Math.min(next, g.at(-1)!.end + 0.35) };
  }).filter((p) => p.end > p.start);
}
