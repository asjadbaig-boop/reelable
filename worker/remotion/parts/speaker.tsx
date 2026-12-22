import { OffthreadVideo, staticFile } from "remotion";
import { H, pathAt, videoPlace, W, zoomAt, type PathPoint, type Zoom } from "../../src/layout.ts";
import { useTime } from "../motion.ts";

/** The video itself: follows the face, zooms in time with the speech, and moves into a window when `card` goes to 1. */
export const Speaker = ({ video, path, joins, zooms, card }: { video: string; path: PathPoint[]; joins: number[]; zooms: Zoom[]; card: number }) => {
  const t = useTime(), v = videoPlace(pathAt(path, t, joins), card, zoomAt(zooms, t)), src = staticFile(video);
  const gap = v.box.h - (v.y + H * v.scale);
  return (
    <div style={{ position: "absolute", left: v.box.x, top: v.box.y, width: v.box.w, height: v.box.h, borderRadius: v.radius, overflow: "hidden",
      boxShadow: card > 0 ? `0 24px 60px rgba(0,0,0,${0.36 * card}), 0 0 0 ${8 * card}px rgba(255,255,255,.95)` : undefined }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transformOrigin: "0 0", transform: `translate(${v.x}px, ${v.y}px) scale(${v.scale})` }}>
        {/* When the picture moves up, the last bit of it is stretched and blurred to fill the strip below, behind Instagram's text. */}
        {gap > 0.5 ? <div style={{ position: "absolute", top: H - 200, left: 0, width: W, height: 700, overflow: "hidden" }}>
          <OffthreadVideo muted src={src} style={{ position: "absolute", left: -W * 0.3, top: -(H - 100) * 8, width: W * 1.6, height: H * 8, maxWidth: "none", objectFit: "fill", filter: "blur(130px) brightness(.8)" }} /></div> : null}
        <OffthreadVideo muted src={src} style={{ position: "absolute", width: W, height: H,
          maskImage: gap > 0.5 ? "linear-gradient(to bottom, #000 calc(100% - 160px), transparent)" : undefined }} />
      </div>
    </div>
  );
};
