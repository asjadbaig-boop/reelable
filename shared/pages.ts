// Groups words into the short lines shown on screen. Used by the worker, by Remotion and by the page for corrections.
export type Word = {
  text: string; start: number; end: number;
  /** The speaker paused before this word (the pause itself may be cut out). */
  afterPause?: boolean;
  /** An important word, shown stronger. */
  strong?: boolean;
  /** Words with the same number belong together. A line never runs from one phrase into the next. */
  phrase?: number;
};

export type Page<W extends Word = Word> = { words: W[]; start: number; end: number };

/** Letters as people see them: a letter with its signs, as in Indian scripts, counts as one. */
export const visibleLength = (text: string) =>
  [...new Intl.Segmenter("hi", { granularity: "grapheme" }).segment(text)].length;

type Limits = { maxWords: number; maxLetters: number; maxGap: number };

/** Small words that belong to the word after them: "and everything", never "features and". */
const LEADS_ON = /^(a|an|the|my|our|your|his|her|their|its|and|or|but|if|of|to|in|on|at|for|from|with|by|as|that|i)$/i;

/** As few lines as possible, and those as even as possible, so no short word is left alone on a line. */
function inLines<W extends Word>(words: W[], o: Limits): W[][] {
  /** The best way to break the first 0, 1, 2 ... words. */
  const best: { lines: W[][]; cost: number }[] = [{ lines: [], cost: 0 }];
  for (let end = 1; end <= words.length; end++) for (let from = end - 1; from >= Math.max(0, end - o.maxWords); from--) {
    const line = words.slice(from, end), long = visibleLength(line.map((w) => w.text).join(" "));
    if (long > o.maxLetters && line.length > 1) break;
    const cost = best[from].cost + 1e6 + long ** 2 + (end < words.length && LEADS_ON.test(line.at(-1)!.text) ? 100 : 0);
    // When two ways are equally good, the later line is the longer one: "we will share / our details below".
    if (!best[end] || cost <= best[end].cost) best[end] = { lines: [...best[from].lines, line], cost };
  }
  return best[words.length].lines;
}

/** The shortest time in which a line can be read. */
const READABLE = 0.6;
/** What is said very fast gets longer lines (with smaller letters) instead of several lines that only flash up. */
function readable<W extends Word>(words: W[], o: Limits): W[][] {
  const lines = inLines(words, o), each = (words.at(-1)!.end - words[0].start) / lines.length;
  return lines.length > 1 && each < READABLE ? inLines(words, { ...o, maxWords: o.maxWords + 2, maxLetters: o.maxLetters * 1.3 }) : lines;
}

export function makePages<W extends Word>(words: W[], o: Limits = { maxWords: 4, maxLetters: 20, maxGap: 0.45 }): Page<W>[] {
  const parts: W[][] = [];
  for (const w of words) {
    const last = parts.at(-1)?.at(-1);
    const goesOn = last && w.phrase === last.phrase && !w.afterPause && w.start - last.end <= o.maxGap && !/[.?!।]$/.test(last.text);
    if (goesOn) parts.at(-1)!.push(w); else parts.push([w]);
  }
  const groups = parts.flatMap((p) => readable(p, o));
  return groups.map((g, i) => {
    const next = groups[i + 1]?.[0].start ?? Infinity;
    // Stay a moment after the last word, but never over the next line.
    return { words: g, start: g[0].start, end: Math.min(next, g.at(-1)!.end + 0.35) };
  }).filter((p) => p.end > p.start);
}
