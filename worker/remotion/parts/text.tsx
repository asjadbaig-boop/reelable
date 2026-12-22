import type { CSSProperties } from "react";
import { FONT, textWidth, type Weight } from "../fonts.ts";

/** Largest letters that fit the box in 1 to 3 lines. `extra`: room for padding around a line, in letter sizes. */
export function fit(text: string, w: number, h: number, max: number, o: { line?: number; extra?: number; gap?: number; lines?: number; weight?: Weight } = {}) {
  const { line = 1.2, extra = 0, gap = 0, lines: most = 3, weight = 800 } = o;
  const words = text.split(/\s+/).filter(Boolean), tries: string[][] = [[words.join(" ")]];
  for (let i = 1; i < words.length && most > 1; i++) {
    tries.push([words.slice(0, i).join(" "), words.slice(i).join(" ")]);
    for (let j = i + 1; j < words.length && most > 2; j++) tries.push([words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]);
  }
  return tries.map((lines) => ({ lines, size: Math.min(max, w / Math.max(...lines.map((l) => textWidth(l, weight) + extra)), h / (lines.length * line + (lines.length - 1) * gap)) }))
    .reduce((a, b) => b.size > a.size * 1.04 ? b : a);
}

export const Text = ({ text, w, h, max, line = 1.2, weight = 800, style }: { text: string; w: number; h: number; max: number; line?: number; weight?: Weight; style?: CSSProperties }) => {
  const f = fit(text, w, h, max, { line, weight });
  return <div style={{ fontFamily: FONT, fontWeight: weight, fontSize: f.size, lineHeight: line, letterSpacing: 0, ...style }}>
    {f.lines.map((l, i) => <div key={i} style={{ whiteSpace: "nowrap" }}>{l}</div>)}</div>;
};
