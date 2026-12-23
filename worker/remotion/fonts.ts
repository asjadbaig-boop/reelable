import latin600 from "@fontsource/poppins/files/poppins-latin-600-normal.woff2";
import latin800 from "@fontsource/poppins/files/poppins-latin-800-normal.woff2";
import latinExt600 from "@fontsource/poppins/files/poppins-latin-ext-600-normal.woff2";
import latinExt800 from "@fontsource/poppins/files/poppins-latin-ext-800-normal.woff2";
import devanagari600 from "@fontsource/poppins/files/poppins-devanagari-600-normal.woff2";
import devanagari800 from "@fontsource/poppins/files/poppins-devanagari-800-normal.woff2";
import oriya600 from "@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-600-normal.woff2";
import oriya800 from "@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-800-normal.woff2";

// The captions are English. The Indian letters are for what the owner types, such as the name of the shop, and for older reels.
// One name per file. The browser picks, letter by letter, the first font that has the letter.
export type Weight = 600 | 800;
const FILES: [string, Weight, string][] = [
  ["ReelLatin", 600, latin600], ["ReelLatin", 800, latin800], ["ReelLatinExt", 600, latinExt600], ["ReelLatinExt", 800, latinExt800],
  ["ReelDevanagari", 600, devanagari600], ["ReelDevanagari", 800, devanagari800], ["ReelOriya", 600, oriya600], ["ReelOriya", 800, oriya800]];
export const FONT = [...new Set(FILES.map((f) => f[0]))].join(", ");

export const fontsReady = Promise.all(FILES.map(async ([name, weight, url]) => {
  document.fonts.add(await new FontFace(name, `url(${url})`, { weight: String(weight) }).load());
}));

let context: CanvasRenderingContext2D | null = null;
/** Width of the words at letter size 1. Call only after `fontsReady`. */
export function textWidth(text: string, weight: Weight = 800): number {
  context ??= document.createElement("canvas").getContext("2d")!;
  context.font = `${weight} 100px ${FONT}`;
  return context.measureText(text).width / 100;
}
