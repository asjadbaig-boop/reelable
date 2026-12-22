import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import type { Page } from "../src/pages.ts";
import { FONT, textWidth } from "./fonts.ts";
import { CAPTION, H, W } from "../src/layout.ts";

const GAP = 0.28;

export const Captions = ({ pages, accent, mark }: { pages: Page[]; accent: string; mark?: string }) => {
  const { fps } = useVideoConfig();
  const t = (useCurrentFrame() + 0.5) / fps;
  const page = pages.find((p) => t >= p.start && t < p.end);
  if (!page) return null;
  // The word being spoken; between two words the last one stays lit.
  const current = page.words.findLastIndex((w) => t >= w.start);
  const room = W - CAPTION.left - CAPTION.right;
  // Always one line, so the captions stay below the face. Long lines get smaller letters.
  const wide = page.words.reduce((n, w) => n + textWidth(w.text), (page.words.length - 1) * GAP + 0.16);
  const size = Math.min(88, room / wide);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", paddingBottom: H - CAPTION.bottom, paddingLeft: CAPTION.left, paddingRight: CAPTION.right }}>
      <div style={{ display: "flex", justifyContent: "center", columnGap: size * GAP,
        fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 1.4 }}>
        {page.words.map((w, i) => (
          <span key={i} style={{ position: "relative", color: i === current ? accent : "white", whiteSpace: "nowrap" }}>
            {i === current && w.strong && mark ? <span style={{ position: "absolute", inset: `${size * 0.1}px ${-size * 0.12}px ${size * 0.06}px`,
              background: mark, borderRadius: size * 0.18 }} /> : null}
            <span style={{ position: "relative", WebkitTextStroke: `${size * 0.16}px rgba(0,0,0,0.9)`, paintOrder: "stroke fill",
              strokeLinejoin: "round", textShadow: "0 4px 18px rgba(0,0,0,0.55)" }}>{w.text}</span>
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};
