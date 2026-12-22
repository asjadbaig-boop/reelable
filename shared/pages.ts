// Groups words into the short lines shown on screen. Used by the worker, by Remotion and by the page for corrections.
export type Word = {
  text: string; start: number; end: number;
  /** The speaker paused before this word (the pause itself may be cut out). */
  afterPause?: boolean;
  /** An important word, shown stronger. */
  strong?: boolean;
};

export type Page<W extends Word = Word> = { words: W[]; start: number; end: number };

/** Letters as people see them: a Hindi or Odia letter with its signs counts as one. */
export const visibleLength = (text: string) =>
  [...new Intl.Segmenter("hi", { granularity: "grapheme" }).segment(text)].length;

export function makePages<W extends Word>(words: W[], o = { maxWords: 4, maxLetters: 20, maxGap: 0.45 }): Page<W>[] {
  const groups: W[][] = [];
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
