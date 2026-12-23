import { Freeze, OffthreadVideo, staticFile } from "remotion";
import { H, videoAt, W } from "../../src/layout.ts";
import { useTime } from "../motion.ts";
import type { ReelProps } from "../props.ts";

/** How the edge of the window looks: `line` around it with some `air` in between, and the colour of its shadow. */
type Frame = { line: string; width: number; air?: number; shadow: string };

/** The video itself: follows the face, zooms in time with the speech, and moves from one window to the next. After the last word its last picture stands still. */
export const Speaker = ({ p, frame }: { p: ReelProps; frame: Frame }) =>
  <Freeze frame={p.speechFrames - 1} active={(f) => f >= p.speechFrames}><Moving p={p} frame={frame} /></Freeze>;

const Moving = ({ p, frame }: { p: ReelProps; frame: Frame }) => {
  const v = videoAt(p, useTime());
  if (!v) return null;
  const { box, round } = v, src = staticFile(p.video), gap = box.h - (v.y + H * v.scale), low = box.y + box.h;
  /** 0 on the whole screen, 1 as a window. */
  const k = Math.min(1, (W - box.w) / 90 + Math.max(0, H - box.h - 100) / 300), corners = (more: number) => `${round[0] + more}px ${round[0] + more}px ${round[1] + more}px ${round[1] + more}px`, air = frame.air ?? 0;
  return <>
    {k > 0 ? <div style={{ position: "absolute", left: box.x - air - frame.width, top: box.y - air - frame.width, width: box.w + 2 * (air + frame.width), height: box.h + 2 * (air + frame.width), boxSizing: "border-box", opacity: k,
      borderRadius: corners(air + frame.width), border: `${frame.width}px solid ${frame.line}`, boxShadow: frame.shadow }} /> : null}
    <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, borderRadius: corners(0), overflow: "hidden" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: `translate(${v.x}px, ${v.y}px) scale(${v.scale})` }}>
        {/* When the picture moves up, the last bit of it is stretched and blurred to fill the strip below, behind Instagram's text. */}
        {gap > 0.5 ? <div style={{ position: "absolute", top: H - 200, left: 0, width: W, height: 700, overflow: "hidden" }}>
          <OffthreadVideo muted src={src} style={{ position: "absolute", left: -W * 0.3, top: -(H - 100) * 8, width: W * 1.6, height: H * 8, maxWidth: "none", objectFit: "fill", filter: "blur(130px) brightness(.8)" }} /></div> : null}
        <OffthreadVideo muted src={src} style={{ position: "absolute", width: W, height: H, maskImage: gap > 0.5 ? "linear-gradient(to bottom, #000 calc(100% - 160px), transparent)" : undefined }} />
      </div>
      {/* A soft shade behind the captions keeps white letters readable on a bright picture. */}
      {low > 1560 ? <div style={{ position: "absolute", inset: 0, opacity: Math.min(1, (low - 1560) / 300), background: "linear-gradient(to bottom, transparent 58%, rgba(0,0,0,.5) 80%, rgba(0,0,0,.6))" }} /> : null}
    </div>
  </>;
};

/** Are the captions on the video, or on what is around it? */
export const onVideo = (p: ReelProps, t: number) => { const v = videoAt(p, Math.min(t, (p.speechFrames - 1) / 30)); return !!v && v.box.y + v.box.h > 1450 && v.box.w > 700; };
