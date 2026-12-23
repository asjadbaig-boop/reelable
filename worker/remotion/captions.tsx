import { AbsoluteFill } from "remotion";
import type { Page } from "../../shared/pages.ts";
import { CAPTION, W } from "../src/layout.ts";
import { LETTERS, textWidth, type Face } from "./fonts.ts";
import { between, out, springAt, useTime } from "./motion.ts";

/** "pill": a coloured pill slides along to the word being spoken. "punch": the spoken word is bright and a little larger. "calm": the words only fade in. */
export type CaptionLook = { kind: "pill" | "punch" | "calm"; ink: string; outline: boolean;
  /** For the word that is spoken now, and for the words that matter most. */
  now: string; nowInk: string; strong: string; strongInk: string };
const STYLE = { pill: { face: 800, max: 84, gap: 0.34, pad: 0.17 }, punch: { face: "punch", max: 88, gap: 0.3, pad: 0.06 }, calm: { face: "serif", max: 74, gap: 0.27, pad: 0.04 } } satisfies Record<CaptionLook["kind"], { face: Face; max: number; gap: number; pad: number }>;

/** Each word comes in when it is said. Always one line in the same place; long lines get smaller letters. */
export const Captions = ({ pages, look }: { pages: Page[]; look: CaptionLook }) => {
  const t = useTime() + 0.5 / 30, page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  const { face, max, gap, pad } = STYLE[look.kind], now = Math.max(0, page.words.findLastIndex((w) => t >= w.start)), room = W - CAPTION.left - CAPTION.right;
  const wide = page.words.map((w) => textWidth(w.text, face)), total = wide.reduce((a, b) => a + b, 0) + (wide.length - 1) * gap;
  const size = Math.min(max, room / (total + 2 * pad)), high = size * 1.5, top = CAPTION.top + (CAPTION.bottom - CAPTION.top - high) / 2;
  let x = CAPTION.left + (room - total * size) / 2;
  const at = wide.map((w) => { const place = { x, w: w * size }; x += (w + gap) * size; return place; });
  const outline = look.outline ? { WebkitTextStroke: `${size * 0.1}px rgba(0,0,0,.55)`, paintOrder: "stroke fill", strokeLinejoin: "round" as const, textShadow: "0 3px 14px rgba(0,0,0,.5)" } : {};
  const all = { ...LETTERS[face], fontSize: size, lineHeight: `${high}px` };

  if (look.kind !== "pill") return <AbsoluteFill style={all}>{page.words.map((w, i) => {
    if (t < w.start - 1e-6) return null;
    const quick = look.kind === "punch", s = quick ? springAt(t, w.start - 0.04, "slam") : between(t, w.start - 0.05, w.start + 0.28), spoken = quick && i === now;
    return <span key={i} style={{ position: "absolute", left: at[i].x, top, whiteSpace: "nowrap", color: spoken ? look.now : w.strong ? look.strong : look.ink, opacity: Math.min(1, s * (quick ? 2.5 : 1)),
      transform: quick ? `scale(${(0.7 + 0.3 * s) * (spoken ? 1.05 : 1)})` : `translateY(${(1 - s) * 0.16}em)`, ...outline, ...(look.outline && !quick ? { WebkitTextStroke: undefined, textShadow: "0 2px 6px rgba(0,0,0,.55), 0 0 26px rgba(0,0,0,.6)" } : {}) }}>{w.text}</span>;
  })}</AbsoluteFill>;

  const k = out(Math.min(1, Math.max(0, (t - page.words[now].start) / 0.13))), a = at[Math.max(0, now - 1)], b = at[now], strong = page.words[now].strong;
  const pill = { left: a.x + (b.x - a.x) * k - pad * size, width: a.w + (b.w - a.w) * k + 2 * pad * size };
  const word = (i: number, inPill: boolean) => {
    const w = page.words[i];
    if (t < w.start - 1e-6) return null;
    const s = springAt(t, w.start - 0.04);
    return <span key={i} style={{ position: "absolute", left: at[i].x - (inPill ? pill.left : 0), top: inPill ? 0 : top, whiteSpace: "nowrap", opacity: Math.min(1, s * 2.5), color: inPill ? (strong ? look.strongInk : look.nowInk) : look.ink,
      transform: `translateY(${0.03 + (1 - s) * 0.28}em) scale(${(w.strong ? 0.5 : 0.72) + (w.strong ? 0.5 : 0.28) * s})`, ...(inPill ? {} : outline) }}>{w.text}</span>;
  };
  return (
    <AbsoluteFill style={all}>
      {page.words.map((_, i) => word(i, false))}
      {/* The pill holds its own copy of the words, so letters change colour exactly at its edge while it moves. */}
      <div style={{ position: "absolute", top, height: high, overflow: "hidden", borderRadius: size * 0.26, background: strong ? look.strong : look.now, ...pill,
        boxShadow: "0 8px 22px rgba(0,0,0,.22)", opacity: between(t, page.start, page.start + 0.06), transform: `scale(${now === 0 ? 0.7 + 0.3 * springAt(t, page.start - 0.03) : 1})` }}>
        {page.words.map((_, i) => word(i, true))}
      </div>
    </AbsoluteFill>
  );
};
