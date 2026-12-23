import latin600 from "@fontsource/poppins/files/poppins-latin-600-normal.woff2";
import latin800 from "@fontsource/poppins/files/poppins-latin-800-normal.woff2";
import latin900 from "@fontsource/poppins/files/poppins-latin-900-italic.woff2";
import latinExt600 from "@fontsource/poppins/files/poppins-latin-ext-600-normal.woff2";
import latinExt800 from "@fontsource/poppins/files/poppins-latin-ext-800-normal.woff2";
import latinExt900 from "@fontsource/poppins/files/poppins-latin-ext-900-italic.woff2";
import serif from "@fontsource/fraunces/files/fraunces-latin-600-normal.woff2";
import serifExt from "@fontsource/fraunces/files/fraunces-latin-ext-600-normal.woff2";
import devanagari600 from "@fontsource/poppins/files/poppins-devanagari-600-normal.woff2";
import devanagari800 from "@fontsource/poppins/files/poppins-devanagari-800-normal.woff2";
import oriya600 from "@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-600-normal.woff2";
import oriya800 from "@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-800-normal.woff2";

/** 600 and 800: Poppins, for everything clean. "punch": its heaviest letters, leaning forward, for Offer. "serif": Fraunces, for Shop intro. */
export type Face = 600 | 800 | "punch" | "serif";
// One name per file. The browser picks, letter by letter, the first font that has the letter. The sign ₹ is in the "Ext" files.
// The captions are English. The Indian letters are for what the owner types, such as the name of the shop.
const FILES: [string, string, string][] = [
  ["ReelLatin", "600", latin600], ["ReelLatin", "800", latin800], ["ReelLatinExt", "600", latinExt600], ["ReelLatinExt", "800", latinExt800],
  ["ReelPunch", "italic 900", latin900], ["ReelPunchExt", "italic 900", latinExt900], ["ReelSerif", "600", serif], ["ReelSerifExt", "600", serifExt],
  ["ReelDevanagari", "600", devanagari600], ["ReelDevanagari", "800", devanagari800], ["ReelOriya", "600", oriya600], ["ReelOriya", "800", oriya800]];

const letters = (name: string, fontWeight: number, fontStyle: "normal" | "italic" = "normal") => ({ fontFamily: `${name}, ${name}Ext, ReelLatin, ReelLatinExt, ReelDevanagari, ReelOriya`, fontWeight, fontStyle });
/** The style for a piece of text. */
export const LETTERS = { 600: letters("ReelLatin", 600), 800: letters("ReelLatin", 800), punch: letters("ReelPunch", 900, "italic"), serif: letters("ReelSerif", 600) } satisfies Record<Face, object>;

export const fontsReady = Promise.all(FILES.map(async ([name, how, url]) => {
  document.fonts.add(await new FontFace(name, `url(${url})`, { weight: how.replace("italic ", ""), style: how.startsWith("italic") ? "italic" : "normal" }).load());
}));

let context: CanvasRenderingContext2D | null = null;
/** Width of the words at letter size 1. Call only after `fontsReady`. */
export function textWidth(text: string, face: Face = 800): number {
  context ??= document.createElement("canvas").getContext("2d")!;
  const l = LETTERS[face];
  context.font = `${l.fontStyle} ${l.fontWeight} 100px ${l.fontFamily}`;
  return context.measureText(text).width / 100;
}
