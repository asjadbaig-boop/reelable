import { Img, staticFile } from "remotion";
import { between, springAt, useTime } from "../motion.ts";

export type Photo = { file: string; width: number; height: number; cutout: boolean };

/** The product springs in with a soft shadow and then floats slowly. Without a clean cut-out the photo stays on a card. */
export const ProductCutout = ({ photo, w, h, at }: { photo: Photo; w: number; h: number; at: number }) => {
  const t = useTime(), s = springAt(t, at, "heavy"), live = Math.max(0, t - at);
  const k = Math.min(w / photo.width, h / photo.height), pw = photo.width * k, ph = photo.height * k;
  const ring = Math.min(w, h) * 0.98;
  return (
    <div style={{ position: "relative", width: w, height: h, display: "flex", alignItems: "center", justifyContent: "center" }}>
      {photo.cutout ? <>
        <div style={{ position: "absolute", width: ring, height: ring, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,255,255,.34), rgba(255,255,255,.1) 62%, transparent 72%)", transform: `scale(${between(t, at, at + 0.5)})` }} />
        <div style={{ position: "absolute", width: ring, height: ring, borderRadius: "50%", border: "3px solid rgba(255,255,255,.3)", opacity: between(t, at + 0.1, at + 0.5), transform: `scale(${0.7 + 0.3 * between(t, at + 0.1, at + 0.8)})` }} />
      </> : null}
      <div style={{ opacity: between(t, at, at + 0.1), transform: `translateY(${(1 - s) * 190 + Math.sin(live * 1.7) * 7}px) scale(${(0.55 + 0.45 * s) * (1 + Math.min(live, 7) * 0.006)}) rotate(${(1 - s) * -14 + Math.sin(live * 1.1) * 1.1}deg)` }}>
        <Img src={staticFile(photo.file)} style={{ display: "block", width: pw, height: ph, borderRadius: photo.cutout ? 0 : 36,
          filter: photo.cutout ? "drop-shadow(0 34px 34px rgba(0,0,0,.36))" : undefined, boxShadow: photo.cutout ? undefined : "0 26px 60px rgba(0,0,0,.36)" }} />
      </div>
    </div>
  );
};
