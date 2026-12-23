import type { CSSProperties, ReactNode } from "react";
import type { Box } from "../../src/layout.ts";
import { LETTERS, textWidth, type Face } from "../fonts.ts";

type Fit = { line?: number; extra?: number; gap?: number; lines?: number; face?: Face; spacing?: number };
/** Largest letters that fit the box in 1 to 3 lines. `extra`: room for padding around a line, `spacing`: between the letters, both in letter sizes. */
export function fit(text: string, w: number, h: number, max: number, o: Fit = {}) {
  const { line = 1.2, extra = 0, gap = 0, lines: most = 3, face = 800, spacing = 0 } = o;
  const words = text.split(/\s+/).filter(Boolean), tries: string[][] = [[words.join(" ")]];
  for (let i = 1; i < words.length && most > 1; i++) {
    tries.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    for (let j = i + 1; j < words.length && most > 2; j++) tries.push([words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]);
  }
  const all = tries.map((lines) => { const widest = Math.max(...lines.map((l) => textWidth(l, face) + extra + l.length * spacing)); return { lines, widest, size: Math.min(max, w / widest, h / (lines.length * line + (lines.length - 1) * gap)) }; });
  const best = Math.max(...all.map((a) => a.size));
  // About the same size: then fewer lines, and lines of about the same length, so that no word stands there alone.
  return all.filter((a) => a.size * 1.04 >= best).sort((a, b) => a.lines.length - b.lines.length || a.widest - b.widest)[0];
}
/** Hindi and Odia letters are taller than English ones. */
export const lineOf = (text: string, usual: number) => /[\u0900-\u0dff]/.test(text) ? Math.max(1.42, usual) : usual;

/** The height a text really needs, so that everything around it can move up. */
export function tall(text: string, w: number, h: number, max: number, o: Omit<Fit, "extra" | "gap"> = {}) { const line = lineOf(text, o.line ?? 1.2), f = fit(text, w, h, max, { ...o, line }); return f.lines.length * f.size * line; }
/** Is an offer so long that its letters would get small on one line of this width? */
export const isLong = (text: string, w: number, size: number, face: Face) => textWidth(text, face) * size > w;
/** When each word of a title comes in. All are there, or nearly, in the very first picture, because phones show that one before the reel starts. */
export const early = (count: number, soonest: number, spread: number, step: number) => (n: number) => soonest + n * Math.min(step, spread / Math.max(1, count - 1));

export const Text = ({ text, w, h, max, style, ...o }: { text: string; w: number; h: number; max: number; style?: CSSProperties } & Omit<Fit, "extra" | "gap">) => {
  const line = lineOf(text, o.line ?? 1.2), f = fit(text, w, h, max, { ...o, line });
  return <div style={{ ...LETTERS[o.face ?? 800], fontSize: f.size, lineHeight: line, letterSpacing: `${o.spacing ?? 0}em`, ...style }}>
    {f.lines.map((l, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{l}</div>)}</div>;
};

/** A box at its place, with its content in the middle. */
export const At = ({ box, children, style }: { box: Box; children?: ReactNode; style?: CSSProperties }) =>
  <div style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", ...style }}>{children}</div>;
