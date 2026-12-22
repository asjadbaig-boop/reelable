import type { Box } from "../../src/layout.ts";
import type { Timeline } from "../../src/timeline.ts";
import { FONT, textWidth } from "../fonts.ts";
import { between, leave, springAt, useTime } from "../motion.ts";
import type { Theme } from "../theme.ts";
import { fit } from "./text.tsx";

const PAD = 0.26, LINE = 1.26, GAP = 0.1;

/** Big title in the first two seconds: colour plates open one after the other, the last word of an offer flips colour. */
export const HookTitle = ({ hook, box, theme }: { hook: NonNullable<Timeline["hook"]>; box: Box; theme: Theme }) => {
  const t = useTime();
  const small = hook.kicker ? Math.min(46, (box.w - 60) / textWidth(hook.kicker, 600)) : 0, top = small ? small * 1.7 + 16 : 0;
  const f = fit(hook.text, box.w, box.h - top, 168, { line: LINE, gap: GAP, extra: 2 * PAD + 0.1 });
  const words = hook.text.split(/\s+/), flip = hook.kind === "offer" && words.length > 2;
  const away = leave(t, hook.end);
  return (
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", fontFamily: FONT, opacity: away, transform: `translateY(${(1 - away) * 40}px)` }}>
      {small ? <div style={{ fontWeight: 600, fontSize: small, lineHeight: 1.7, padding: "0 28px", borderRadius: 999, marginBottom: 16, background: theme.paper, color: theme.colorOnPaper,
        whiteSpace: "nowrap", boxShadow: "0 8px 24px rgba(0,0,0,.28)", opacity: between(t, -0.1, 0.02), transform: `scale(${0.6 + 0.4 * springAt(t, -0.1)})` }}>{hook.kicker}</div> : null}
      <div style={{ fontWeight: 800, fontSize: f.size, lineHeight: LINE, transform: "rotate(-1.5deg)", display: "flex", flexDirection: "column", alignItems: "center", rowGap: f.size * GAP }}>
        {f.lines.map((l, i) => {
          const last = flip && i === f.lines.length - 1, all = l.split(" "), tail = last ? all.pop()! : "", at = i * 0.13 - 0.12;
          const plate = (text: string, inverted: boolean, start: number) => (
            <div style={{ padding: `0 ${PAD}em`, whiteSpace: "nowrap", borderRadius: f.size * 0.14, background: inverted ? theme.paper : theme.color, color: inverted ? theme.colorOnPaper : theme.onColor,
              boxShadow: "0 12px 34px rgba(0,0,0,.34)", opacity: between(t, start, start + 0.08),
              transform: inverted ? `scale(${0.4 + 0.6 * springAt(t, start)})` : `translateY(${(1 - springAt(t, start)) * 60}px)` }}>{text}</div>);
          return <div key={i} style={{ display: "flex", columnGap: f.size * 0.1 }}>
            {all.length ? plate(all.join(" "), false, at) : null}{tail ? plate(tail, true, at + 0.2) : null}</div>;
        })}
      </div>
    </div>
  );
};
