// All colours come from the logo's own colour, plus white and one very dark shade of it.
export type Theme = { color: string; deep: string; night: string; onColor: string; colorOnPaper: string; paper: string };

const parts = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const join = (c: number[]) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
/** k = 1 keeps the colour, 0 is black. */
const darker = (hex: string, k: number) => join(parts(hex).map((v) => v * k));

export function themeOf(color: string, ink: string): Theme {
  const night = darker(color, 0.13);
  return { color, deep: darker(color, 0.66), night, onColor: ink, colorOnPaper: ink === "#ffffff" ? color : night, paper: "#ffffff" };
}
