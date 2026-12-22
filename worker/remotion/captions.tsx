import { AbsoluteFill } from "remotion";
import { CAPTION, W } from "../src/layout.ts";
import type { Page } from "../../shared/pages.ts";
import { FONT, textWidth } from "./fonts.ts";
import { between, out, springAt, useTime } from "./motion.ts";

const GAP = 0.34, PAD = 0.17;
/** Colours of the moving pill and its word; `strong` is for words that matter most. */
export type CaptionLook = { pill: string; ink: string; strongPill: string; strongInk: string; outline: boolean };

/** Each word pops up when it is said. A coloured pill slides along to the word being spoken. */
export const Captions = ({ pages, look }: { pages: Page[]; look: CaptionLook }) => {
  const t = useTime() + 0.5 / 30, page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  const now = Math.max(0, page.words.findLastIndex((w) => t >= w.start)), room = W - CAPTION.left - CAPTION.right;
  // Always one line, so the captions stay below the face. Long lines get smaller letters.
  const wide = page.words.map((w) => textWidth(w.text)), total = wide.reduce((a, b) => a + b, 0) + (wide.length - 1) * GAP;
  const size = Math.min(84, room / (total + 2 * PAD)), high = size * 1.5, top = CAPTION.top + (CAPTION.bottom - CAPTION.top - high) / 2;
  let x = CAPTION.left + (room - total * size) / 2;
  const at = wide.map((w) => { const place = { x, w: w * size }; x += (w + GAP) * size; return place; });
  const k = out(Math.min(1, Math.max(0, (t - page.words[now].start) / 0.13))), a = at[Math.max(0, now - 1)], b = at[now], strong = page.words[now].strong;
  const pill = { left: a.x + (b.x - a.x) * k - PAD * size, width: a.w + (b.w - a.w) * k + 2 * PAD * size };
  const word = (i: number, inPill: boolean) => {
    const w = page.words[i];
    if (t < w.start - 1e-6) return null;
    const s = springAt(t, w.start - 0.04);
    return <span key={i} style={{ position: "absolute", left: at[i].x - (inPill ? pill.left : 0), top: inPill ? 0 : top, whiteSpace: "nowrap", opacity: Math.min(1, s * 2.5), color: inPill ? (strong ? look.strongInk : look.ink) : "#ffffff",
      transform: `translateY(${0.03 + (1 - s) * 0.28}em) scale(${(w.strong ? 0.5 : 0.72) + (w.strong ? 0.5 : 0.28) * s})`,
      ...(inPill || !look.outline ? {} : { WebkitTextStroke: `${size * 0.1}px rgba(0,0,0,.55)`, paintOrder: "stroke fill", strokeLinejoin: "round", textShadow: "0 3px 14px rgba(0,0,0,.5)" }) }}>{w.text}</span>;
  };
  return (
    <AbsoluteFill style={{ fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: `${high}px` }}>
      {page.words.map((_, i) => word(i, false))}
      {/* The pill holds its own copy of the words, so letters change colour exactly at its edge while it moves. */}
      <div style={{ position: "absolute", top, height: high, overflow: "hidden", borderRadius: size * 0.26, background: strong ? look.strongPill : look.pill, ...pill,
        boxShadow: "0 8px 22px rgba(0,0,0,.28)", opacity: between(t, page.start, page.start + 0.06), transform: `scale(${now === 0 ? 0.7 + 0.3 * springAt(t, page.start - 0.03) : 1})` }}>
        {page.words.map((_, i) => word(i, true))}
      </div>
    </AbsoluteFill>
  );
};
