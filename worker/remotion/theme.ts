// The colours of a reel. They come from the shop's own colour, plus white, a very dark shade of it, and one tone of each template.
import { blend, brightness, contrast, darker } from "../src/colors.ts";

export type Theme = { color: string; deep: string; night: string; onColor: string; paper: string;
  /** The shop's colour for letters on a light background: as it is, or a little darker when it would be hard to read. */
  accent: string;
  /** New arrival: the light room. */
  mist: string; haze: string;
  /** Offer: the bright colour of price and offer. */
  bright: string;
  /** Shop intro: warm paper, thin golden lines, dark ink, and the wall behind a product. */
  cream: string; sand: string; gold: string; ink: string; wall: [string, string] };

const CREAM = "#fbf5e9", SAND = "#f1e5cf";

export function themeOf(color: string, ink: string): Theme {
  // Yellow letters on a yellow shop colour would get lost.
  const bright = contrast(color, "#ffd21f") < 1.6 ? "#ffffff" : "#ffd21f";
  return { color, deep: darker(color, (c) => brightness(c) <= 0.1, 0.36), night: blend(color, "#000000", 0.86), onColor: ink, paper: "#ffffff", accent: darker(color, (c) => contrast(c, SAND) >= 4.5),
    mist: blend("#ffffff", color, 0.05), haze: blend("#ffffff", color, 0.13), bright,
    cream: CREAM, sand: SAND, gold: "#b88a3e", ink: blend(color, "#1c120b", 0.86), wall: [blend(CREAM, color, 0.05), blend("#ead9bb", color, 0.12)] };
}
