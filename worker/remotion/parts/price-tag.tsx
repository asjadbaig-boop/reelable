import { FONT, textWidth } from "../fonts.ts";
import { between, springAt, swing, useTime } from "../motion.ts";
import type { Theme } from "../theme.ts";

/** Hanging price tag. It drops in, swings around its hole and comes to rest. Shows the owner's text unchanged. */
export const PriceTag = ({ text, w, h, at, theme }: { text: string; w: number; h: number; at: number; theme: Theme }) => {
  const t = useTime();
  const size = Math.min(h * 0.68, (w - h * 0.95) / textWidth(text)), wide = textWidth(text) * size + h * 0.95;
  const nose = h * 0.36, r = h * 0.13, hole = nose + h * 0.06;
  const path = `M ${nose + r} 0 H ${wide - r * 1.6} Q ${wide} 0 ${wide} ${r * 1.6} V ${h - r * 1.6} Q ${wide} ${h} ${wide - r * 1.6} ${h} H ${nose + r} Q ${nose} ${h} ${nose - r * 0.8} ${h - r} L ${r * 0.5} ${h / 2 + r} Q 0 ${h / 2} ${r * 0.5} ${h / 2 - r} L ${nose - r * 0.8} ${r} Q ${nose} 0 ${nose + r} 0 Z`;
  return (
    <div style={{ position: "relative", width: wide, height: h, opacity: between(t, at, at + 0.08), transformOrigin: `${hole}px ${h / 2}px`,
      transform: `translateY(${(1 - springAt(t, at)) * -70}px) scale(${0.5 + 0.5 * springAt(t, at)}) rotate(${swing(t, at, -13)}deg)` }}>
      <svg width={wide} height={h} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "drop-shadow(0 12px 18px rgba(0,0,0,.3))" }}>
        <path d={path} fill={theme.paper} />
        <circle cx={hole} cy={h / 2} r={h * 0.085} fill={theme.night} />
        <path d={`M ${hole} ${h / 2} C ${hole - h * 0.35} ${h * 0.35} ${hole - h * 0.4} ${-h * 0.05} ${hole - h * 0.12} ${-h * 0.2}`} fill="none" stroke={theme.night} strokeWidth={h * 0.03} strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", left: hole + h * 0.2, top: 0, lineHeight: `${h * 1.03}px`, fontFamily: FONT, fontWeight: 800, fontSize: size, color: theme.colorOnPaper, whiteSpace: "nowrap" }}>{text}</div>
    </div>
  );
};
