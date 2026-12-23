import type { CSSProperties } from "react";
import { Img, staticFile } from "remotion";

export type Photo = { file: string; width: number; height: number; cutout: boolean };

/** Size of a product picture inside a box. Very long and narrow photos lose a little at their ends, never more than a quarter, so that they do not stand there like a stripe. A cut-out product is always whole. */
export function pictureSize(p: Photo, w: number, h: number) {
  const a = p.width / p.height, shown = p.cutout ? a : a < 0.75 ? Math.min(0.75, a / 0.75) : a > 1.34 ? Math.max(1.34, a * 0.75) : a, k = Math.min(w / shown, h);
  return { w: k * shown, h: k };
}

/** The photo itself, filling the given size. `zoom` moves into it. */
export const Picture = ({ photo, w, h, zoom = 1, style }: { photo: Photo; w: number; h: number; zoom?: number; style?: CSSProperties }) =>
  <div style={{ width: w, height: h, overflow: photo.cutout ? undefined : "hidden", ...style }}>
    <Img src={staticFile(photo.file)} style={{ display: "block", width: "100%", height: "100%", objectFit: photo.cutout ? "contain" : "cover", transform: `scale(${zoom})` }} /></div>;
