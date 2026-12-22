// Time range calculations. Pure functions, no files, no FFmpeg.
// Ranges are half-open: start is included, end is not.

export type Range = { start: number; end: number };

export type CutOptions = {
  /** Pauses shorter than this stay in the video (seconds). */
  minSilence: number;
  /** Quiet time kept on each side of speech (seconds). */
  padding: number;
};

/** Sort, clip to 0..duration, drop empty ranges, and join ranges that touch. */
export function mergeRanges(ranges: Range[], duration: number): Range[] {
  const sorted = ranges
    .map((r) => ({ start: Math.max(0, r.start), end: Math.min(duration, r.end) }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out.at(-1);
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

/** Everything in 0..duration that is not covered by the given ranges. */
export function invertRanges(ranges: Range[], duration: number): Range[] {
  const out: Range[] = [];
  let at = 0;
  for (const r of mergeRanges(ranges, duration)) {
    if (r.start > at) out.push({ start: at, end: r.start });
    at = r.end;
  }
  if (duration > at) out.push({ start: at, end: duration });
  return out;
}

/** Which quiet parts to remove. Dead time at the start and end goes even if it is short. */
export function pausesToRemove(speech: Range[], duration: number, o: CutOptions): Range[] {
  const merged = mergeRanges(speech, duration);
  if (merged.length === 0) return []; // No speech found: we are unsure, so keep everything.
  return invertRanges(merged, duration)
    .filter((g) => g.start === 0 || g.end === duration || g.end - g.start >= o.minSilence)
    .map((g) => ({
      start: g.start === 0 ? 0 : g.start + o.padding,
      end: g.end === duration ? duration : g.end - o.padding,
    }))
    .filter((g) => g.end > g.start);
}

export type FramePlan = { keep: Range[]; remove: Range[] };

/**
 * Final decision, in whole video frames, so picture and sound are cut at exactly the same place.
 * Pauses are rounded so they shrink, never growing into speech.
 * `extraRemove` (seconds) is for later phases: weak takes, repeats and filler words.
 */
export function planCuts(
  speech: Range[], totalFrames: number, fps: number, o: CutOptions, extraRemove: Range[] = [],
): FramePlan {
  const EPS = 1e-6;
  const pauses = pausesToRemove(speech, totalFrames / fps, o).map((r) => ({
    start: Math.ceil(r.start * fps - EPS),
    end: Math.floor(r.end * fps + EPS),
  })).filter((r) => r.end - r.start >= 2); // Not worth a cut below two frames.
  const extra = extraRemove.map((r) => ({
    start: Math.round(r.start * fps), end: Math.round(r.end * fps),
  }));
  const remove = mergeRanges([...pauses, ...extra], totalFrames);
  return { remove, keep: invertRanges(remove, totalFrames) };
}

/** Where a moment of the original lands in the cut video. Null if that moment was removed. */
export function mapTime(t: number, keep: Range[]): number | null {
  let before = 0;
  for (const k of keep) {
    if (t >= k.start && t < k.end) return before + (t - k.start);
    before += k.end - k.start;
  }
  return null;
}
