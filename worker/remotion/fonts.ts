import latin from "@fontsource/noto-sans/files/noto-sans-latin-800-normal.woff2";
import latinExt from "@fontsource/noto-sans/files/noto-sans-latin-ext-800-normal.woff2";
import devanagari from "@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-800-normal.woff2";
import oriya from "@fontsource/noto-sans-oriya/files/noto-sans-oriya-oriya-800-normal.woff2";
import { cancelRender, continueRender, delayRender } from "remotion";

// One name per file. The browser picks, letter by letter, the first font that has the letter.
const FILES = { ReelLatin: latin, ReelLatinExt: latinExt, ReelDevanagari: devanagari, ReelOriya: oriya };
export const FONT = Object.keys(FILES).join(", ");

const wait = delayRender("Loading fonts");
Promise.all(Object.entries(FILES).map(async ([name, url]) => {
  document.fonts.add(await new FontFace(name, `url(${url})`, { weight: "800" }).load());
})).then(() => continueRender(wait), cancelRender);
