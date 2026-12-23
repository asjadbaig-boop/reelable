import { readFile } from "node:fs/promises";
import path from "node:path";
import { Analysis } from "../../shared/plan.ts";
import { ABOUT_WORDS, listed } from "./captions.ts";
import { ffmpeg, probe } from "./ffmpeg.ts";
import { askGemini, TooBusy, type Part } from "./gemini.ts";
import { colourFilter } from "./prepare.ts";
import type { Word } from "./transcript.ts";

/** Used when Google has no room for the question. The reel is still made, and the owner gets the note NOT_WATCHED. */
export const NOTHING_SEEN: Analysis = { summary: "The video could not be watched this time. Nothing is known about what it shows.", hook: { fromWord: 1, toWord: 1, reason: "" },
  weakTakes: [], productVisible: [], highlightWords: [], photos: [], concerns: [] };
/** null = Google was too busy, and `allowed` says that the work may go on without the answer. */
export const orWithout = <T>(work: Promise<T>, allowed: boolean): Promise<T | null> => work.catch((e) => { if (allowed && e instanceof TooBusy) return null; throw e; });

/** Small copies are sent, never the original files. */
export async function analyse(input: string, photos: string[], words: Word[], tmp: string) {
  const small = path.join(tmp, "small.mp4");
  await ffmpeg(["-i", input, "-vf", `scale=-2:640,fps=15,${colourFilter(await probe(input))},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-ac", "1", "-c:a", "aac", "-b:a", "48k", small]);
  const b64 = async (f: string) => (await readFile(f)).toString("base64");
  const parts: Part[] = [{ type: "video", data: await b64(small), mime_type: "video/mp4", processing: { type: "static", fps: 4 } }];
  for (const [i, p] of photos.entries()) {
    const jpg = path.join(tmp, `photo${i}.jpg`);
    await ffmpeg(["-i", p, "-frames:v", "1", "-vf", "scale='min(768,iw)':-2", "-update", "1", jpg]);
    parts.push({ type: "text", text: `Product photo ${i + 1}:` }, { type: "image", data: await b64(jpg), mime_type: "image/jpeg", resolution: "low" });
  }
  parts.push({ type: "text", text: `The video is a raw clip of an Indian shop owner. These are the captions, word by word, with their numbers and times in seconds. ${ABOUT_WORDS}
${listed(words)}

Report only what you really see and hear, in simple English:
- summary: what happens, in two sentences
- hook: the words (fromWord to toWord, at most 6) that would best catch a shopper in the first two seconds, and why
- weakTakes: whole phrases that are a repeat of something said better elsewhere, a mistake (also a remark to someone behind the camera), or weak. For a repeat, give the worse of the two. Judge by what you hear, not by the captions alone. Empty if there are none. "sure" from 0 to 1.
- productVisible: every time a product or object is held up or shown to the camera, with exact start and end in seconds, and what it is. Not furniture or the room.
- highlightWords: numbers of the words that matter most to a buyer
- photos: what each product photo shows
- concerns: anything the owner should know before posting, such as a spoken price, a product in the video that differs from the photo, or shaky picture` });
  return askGemini({ what: "video analysis", parts, schema: Analysis });
}
