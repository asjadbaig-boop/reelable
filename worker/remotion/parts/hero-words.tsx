import type { Box } from "../../src/layout.ts";
import type { Timeline } from "../../src/timeline.ts";
import { FONT } from "../fonts.ts";
import { between, leave, springAt, useTime } from "../motion.ts";
import type { Theme } from "../theme.ts";
import { fit } from "./text.tsx";

const ICON = {
  place: "M12 2a7.5 7.5 0 0 0-7.5 7.5C4.5 15 12 22 12 22s7.500-7 7.500-12.500A7.500 7.500 0 0 0 12 2Zm0 10.300a2.800 2.800 0 1 1 0-5.600 2.800 2.800 0 0 1 0 5.600Z",
  star: "M12 1.800l3.100 6.500 7.100.900-5.200 4.900 1.300 7.100L12 17.700l-6.300 3.500 1.300-7.100L1.800 9.200l7.100-.900L12 1.800Z",
};

/** A few spoken words, large, each landing at the moment it is said. */
export const HeroWords = ({ hero, box, theme }: { hero: Timeline["heroes"][number]; box: Box; theme: Theme }) => {
  const t = useTime(), words = hero.words.filter((w) => w.text);
  if (!words.length) return null;
  const icon = hero.icon === "none" ? null : ICON[hero.icon], h = Math.min(box.h, 330), side = icon ? 118 : 0;
  const f = fit(words.map((w) => w.text).join(" "), box.w - 88 - side, h - 40, 118, { line: 1.34, lines: 2 });
  const s = springAt(t, hero.start, "calm"), away = leave(t, hero.end);
  let n = 0;
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ display: "flex", alignItems: "center", columnGap: 28, padding: "18px 44px 18px 34px", borderRadius: 38, background: `linear-gradient(135deg, ${theme.color}, ${theme.deep})`,
        boxShadow: "0 18px 46px rgba(0,0,0,.36)", opacity: Math.min(1, s * 2) * away, transform: `translateY(${(1 - s) * 70 + (1 - away) * 40}px)` }}>
        {icon ? <div style={{ width: 90, height: 90, borderRadius: "50%", background: theme.paper, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          transform: `scale(${springAt(t, hero.start + 0.12)})` }}><svg width={54} height={54} viewBox="0 0 24 24"><path d={icon} fill={theme.colorOnPaper} fillRule="evenodd" /></svg></div> : null}
        <div style={{ fontFamily: FONT, fontWeight: 800, fontSize: f.size, lineHeight: 1.34, color: theme.onColor }}>
          {f.lines.map((l, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{l.split(" ").map((text) => {
            // A word of the transcript can hold a space after a correction, so never run past the end.
            const k = n++, p = springAt(t, words[Math.min(k, words.length - 1)].start - 0.04);
            return <span key={k} style={{ display: "inline-block", marginRight: "0.26em", opacity: Math.min(1, p * 1.8), transform: `translateY(${(1 - p) * 0.4}em) scale(${0.7 + 0.3 * p})` }}>{text}</span>;
          })}</div>)}
        </div>
      </div>
    </div>
  );
};
