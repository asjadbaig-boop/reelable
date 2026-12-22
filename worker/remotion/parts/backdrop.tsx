import { AbsoluteFill } from "remotion";
import { useTime } from "../motion.ts";
import type { Theme } from "../theme.ts";

/** The brand colour with depth: a soft light and two large, slow circles. */
export const Backdrop = ({ theme }: { theme: Theme }) => {
  const t = useTime();
  const ring = (x: number, y: number, r: number, k: number) => <div style={{ position: "absolute", left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: "50%", border: "90px solid rgba(255,255,255,.055)", transform: `translate(${Math.sin(t * 0.5 + k) * 26}px, ${Math.cos(t * 0.4 + k) * 26}px)` }} />;
  return <AbsoluteFill style={{ overflow: "hidden", background: `radial-gradient(1100px 1200px at 32% 32%, ${theme.color}, ${theme.color} 35%, ${theme.deep})` }}>
    {ring(1000, 1500, 520, 0)}{ring(40, 160, 380, 2)}</AbsoluteFill>;
};
