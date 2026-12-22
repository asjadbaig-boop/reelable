import { interpolate } from "remotion";
import { FONT } from "../fonts.ts";
import { between, clamped, springAt, useTime } from "../motion.ts";
import type { Theme } from "../theme.ts";
import { fit } from "./text.tsx";

/** Bold offer badge: words land one by one, the last word sits in a bright block, then a light passes over it. */
export const OfferBadge = ({ text, w, h, at, theme, tilt = -2, lines = 2 }: { text: string; w: number; h: number; at: number; theme: Theme; tilt?: number; lines?: number }) => {
  const t = useTime();
  const all = text.split(/\s+/), block = all.length > 2, f = fit(text, w, h, 150, { line: 1.42, extra: block ? 1.25 : 0.8, lines });
  let n = 0;
  return (
    <div style={{ position: "relative", display: "inline-block", opacity: between(t, at, at + 0.08), transform: `scale(${0.5 + 0.5 * springAt(t, at)}) rotate(${tilt}deg)` }}>
      <div style={{ position: "relative", overflow: "hidden", background: theme.night, borderRadius: f.size * 0.3, padding: `0 ${f.size * 0.36}px`, boxShadow: "0 16px 36px rgba(0,0,0,.34)",
        fontFamily: FONT, fontWeight: 800, fontSize: f.size, lineHeight: 1.42, color: theme.paper }}>
        {f.lines.map((l, i) => <div key={i} style={{ display: "flex", justifyContent: "center", alignItems: "center", columnGap: "0.27em", whiteSpace: "nowrap" }}>
          {l.split(" ").map((word) => {
            const k = n++, bright = block && k === all.length - 1, s = springAt(t, at + 0.08 + k * 0.07);
            return <span key={k} style={{ display: "inline-block", opacity: Math.min(1, s * 1.6), transform: `translateY(${(1 - s) * 0.35}em) scale(${bright ? 0.5 + 0.5 * s : 1})`,
              ...(bright ? { background: theme.paper, color: theme.colorOnPaper, borderRadius: "0.18em", padding: "0 0.22em", lineHeight: 1.16 } : {}) }}>{word}</span>;
          })}</div>)}
        <div style={{ position: "absolute", top: "-20%", height: "140%", width: "16%", left: `${interpolate(t, [at + 0.7, at + 1.3], [-30, 120], clamped)}%`, transform: "skewX(-18deg)",
          background: "linear-gradient(90deg, transparent, rgba(255,255,255,.32), transparent)" }} />
      </div>
    </div>
  );
};
