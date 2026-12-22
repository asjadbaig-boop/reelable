import { Img, interpolate, staticFile } from "remotion";
import { between, clamped, springAt, useTime } from "../motion.ts";

export type LogoArt = { file: string; width: number; height: number; tile: boolean };

/** The logo pops up, then a light passes over it once. The logo itself is never changed. */
export const Logo = ({ logo, w, h, at }: { logo: LogoArt; w: number; h: number; at: number }) => {
  const t = useTime(), k = Math.min(w / logo.width, h / logo.height), lw = logo.width * k, lh = logo.height * k, s = springAt(t, at);
  const shine = interpolate(t, [at + 0.45, at + 1.1], [-40, 130], clamped), url = `url(${staticFile(logo.file)})`;
  return (
    <div style={{ position: "relative", width: lw, height: lh, borderRadius: logo.tile ? 18 : 0, overflow: logo.tile ? "hidden" : undefined, opacity: between(t, at, at + 0.1), transform: `scale(${0.4 + 0.6 * s})`,
      boxShadow: logo.tile ? "0 6px 20px rgba(0,0,0,.3)" : undefined }}>
      <Img src={staticFile(logo.file)} style={{ display: "block", width: lw, height: lh, filter: logo.tile ? undefined : "drop-shadow(0 8px 14px rgba(0,0,0,.28))" }} />
      <div style={{ position: "absolute", inset: 0, ...(logo.tile ? {} : { maskImage: url, maskSize: "100% 100%" }),
        background: `linear-gradient(105deg, transparent ${shine - 16}%, rgba(255,255,255,.6) ${shine}%, transparent ${shine + 16}%)` }} />
    </div>
  );
};
