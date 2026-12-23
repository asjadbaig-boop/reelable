import { Img, interpolate, staticFile } from "remotion";
import { between, clamped, springAt, useTime } from "../motion.ts";

export type LogoArt = { file: string; width: number; height: number; tile: boolean };

/** The largest size of the logo inside a box. */
export const logoSize = (logo: LogoArt, w: number, h: number) => { const k = Math.min(w / logo.width, h / logo.height); return { w: logo.width * k, h: logo.height * k }; };
/** The logo comes in, then a light passes over it once. `calm`: it only fades in. The logo itself is never changed. */
export const Logo = ({ logo, w, h, at, calm = false }: { logo: LogoArt; w: number; h: number; at: number; calm?: boolean }) => {
  const t = useTime(), { w: lw, h: lh } = logoSize(logo, w, h);
  const shine = interpolate(t, [at + 0.45, at + 1.1], [-40, 130], clamped), url = `url(${staticFile(logo.file)})`;
  return (
    <div style={{ position: "relative", width: lw, height: lh, borderRadius: logo.tile ? Math.min(18, lh * 0.14) : 0, overflow: logo.tile ? "hidden" : undefined, opacity: between(t, at, at + (calm ? 0.7 : 0.1)),
      transform: calm ? undefined : `scale(${0.4 + 0.6 * springAt(t, at)})`, boxShadow: logo.tile ? "0 6px 20px rgba(0,0,0,.22)" : undefined }}>
      <Img src={staticFile(logo.file)} style={{ display: "block", width: lw, height: lh }} />
      {calm ? null : <div style={{ position: "absolute", inset: 0, ...(logo.tile ? {} : { maskImage: url, maskSize: "100% 100%" }),
        background: `linear-gradient(105deg, transparent ${shine - 16}%, rgba(255,255,255,.6) ${shine}%, transparent ${shine + 16}%)` }} />}
    </div>
  );
};
