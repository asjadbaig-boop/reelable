import latin from "@fontsource/noto-sans/files/noto-sans-latin-800-normal.woff2";
import latinExt from "@fontsource/noto-sans/files/noto-sans-latin-ext-800-normal.woff2";
import devanagari from "@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-800-normal.woff2";
import oriya from "@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-800-normal.woff2";

// One name per file. The browser picks, letter by letter, the first font that has the letter.
const FILES = { ReelLatin: latin, ReelLatinExt: latinExt, ReelDevanagari: devanagari, ReelOriya: oriya };
export const FONT = Object.keys(FILES).join(", ");

export const fontsReady = Promise.all(Object.entries(FILES).map(async ([name, url]) => {
  document.fonts.add(await new FontFace(name, `url(${url})`, { weight: "800" }).load());
}));

let context: CanvasRenderingContext2D | null = null;
/** Width of the words at letter size 1. Call only after `fontsReady`. */
export function textWidth(text: string): number {
  context ??= document.createElement("canvas").getContext("2d")!;
  context.font = `800 100px ${FONT}`;
  return context.measureText(text).width / 100;
}
