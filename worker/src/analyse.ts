// What the video shows. Google's Gemini watches it. When Google is busy, Claude looks at still pictures from it instead.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Analysis } from "../../shared/plan.ts";
import { hash, once, saved } from "./cache.ts";
import { listed } from "./captions.ts";
import { askClaude, type Picture } from "./claude.ts";
import { ffmpeg } from "./ffmpeg.ts";
import { askGemini, type Part, type Usage } from "./gemini.ts";
import { Plain } from "./plain.ts";
import type { Word } from "./transcript.ts";

/** Used when nobody could look. The reel is still made, and the owner gets the note NOT_WATCHED. */
export const NOTHING_SEEN: Analysis = { summary: "The video could not be watched this time. Nothing is known about what it shows.", weakTakes: [], productVisible: [], photos: [], concerns: [] };

/** The numbers are those of the words that were heard, so nobody has to wait for the English captions. */
const question = (heard: Word[], second: string) => `These words were recognised automatically, in the language that was spoken, with their numbers and times in seconds. A word can be wrong.
${listed(heard)}
${second ? `
A rough English translation of the whole speech: ${JSON.stringify(second)}
` : ""}
Report only what is really there, in simple English:
- summary: what happens and what is shown, in two sentences.
- weakTakes: whole sentences that only repeat what is said better elsewhere, a mistake that the speaker starts again or corrects, or a remark to someone behind the camera. For a repeat, give the worse of the two. fromWord and toWord are the numbers of the first and the last word. "sure" from 0 to 1. Usually there are none, then the list is empty.
- productVisible: every time a product is held up or shown to the camera, with its start and end in seconds, and what it is. Not furniture, not the room, not the clothes the speaker wears.
- photos: for every product photo what it shows ("shows"), and whether it belongs to this video ("match"): "yes" when it shows the product that the speaker shows or talks about, or one of the same kind; "no" only when it is clearly a different kind of thing; "unclear" when the video does not tell. "why": one short sentence for the shop owner, empty for "yes".
- concerns: what the owner should know about the picture before posting, such as a blurred, dark or shaky part. One short sentence each, in simple words, at most 3. Usually empty.`;

/** Product photos, small enough to be sent. */
const smallPhotos = (photos: string[], tmp: string, size: number) => Promise.all(photos.map(async (p, i) => {
  const jpg = path.join(tmp, `photo${i}-${size}.jpg`);
  await ffmpeg(["-i", p, "-frames:v", "1", "-vf", `scale='min(${size},iw)':'min(${size},ih)':force_original_aspect_ratio=decrease`, "-update", "1", jpg]);
  return readFile(jpg);
}));

/** At most one picture per second, and not more than this. A picture of this height costs about 250 tokens. */
const MOST = 60, HEIGHT = 588;

/** Still pictures from the start of the video up to `end`, and the seconds between two of them. */
export async function stills(video: string, end: number, tmp: string): Promise<{ pictures: Picture[]; step: number }> {
  const step = Math.max(1, end / MOST), at = (t: string) => `floor(${t}/${step.toFixed(4)}+0.01)`;
  // The first picture of every step, so the times stay right in a long video as well.
  await ffmpeg(["-i", video, "-t", end.toFixed(3), "-vf", `select='isnan(prev_selected_t)+gt(${at("t")},${at("prev_selected_t")})',scale=-2:${HEIGHT}`, "-fps_mode", "passthrough", "-q:v", "4", path.join(tmp, "still-%03d.jpg")]);
  const files = (await readdir(tmp)).filter((f) => /^still-\d+\.jpg$/.test(f)).sort();
  return { step, pictures: await Promise.all(files.map(async (f, i) => ({ label: `Picture at ${(i * step).toFixed(1)} s:`, jpeg: await readFile(path.join(tmp, f)) }))) };
}

const PICTURES = `You check raw clips of shop owners in India who talk to their customers, before the clips are edited. You cannot hear the clip and you do not see it move. You see still pictures from it, each with its time, and the words that were recognised. Say what you can really see, and never guess.`;

export type Watched = { value: Analysis; usage: Usage };
export type Look = { analysis: Analysis; usage: Usage | null; fromCache: boolean; by: "video" | "pictures" | "nobody"; pictures: number; tries: Usage[]; why: string };

/**
 * Never stops the work. `video` is upright, with normal colours and without sound, `input` the raw file with the sound.
 * Small copies are sent, never the original files. `key`: a code for the content of the video and the photos. `memory`: see `askGemini`.
 */
export async function look(o: { video: string; input: string; key: string; photos: string[]; heard: Word[]; second: string; tmp: string; cache: string; memory: string }): Promise<Look> {
  const text = question(o.heard, o.second), end = o.heard.at(-1)!.end + 0.5;
  const video = hash("analysis-3", o.key, text), pictures = hash("pictures-1", o.key, text, process.env.CLAUDE_MODEL ?? "");
  // Whatever was paid for before is used again, no matter who it was.
  for (const [id, by] of [[video, "video"], [pictures, "pictures"]] as const) {
    const a = await saved<Watched>(o.cache, id);
    if (a) return { analysis: a.value, usage: a.usage, fromCache: true, by, pictures: 0, tries: [], why: "" };
  }
  const small = path.join(o.tmp, "small.mp4"), tries: Usage[] = [], why: string[] = [];
  const failed = (e: unknown) => { if (e instanceof Plain) tries.push(...e.usage); why.push(e instanceof Error ? e.message : String(e)); };
  const nobody = (): Look => ({ analysis: NOTHING_SEEN, usage: null, fromCache: false, by: "nobody", pictures: 0, tries, why: why.join("\n") });
  try {
    await ffmpeg(["-i", o.video, "-i", o.input, "-map", "0:v:0", "-map", "1:a:0", "-vf", "fps=15,scale=-2:640", "-c:v", "libx264", "-preset", "veryfast", "-crf", "28", "-af", "aresample=async=1:first_pts=0", "-ac", "1", "-c:a", "aac", "-b:a", "48k", small]);
  } catch (e) { failed(e); return nobody(); }
  try {
    const b64 = (b: Buffer) => b.toString("base64"), parts: Part[] = [{ type: "video", data: b64(await readFile(small)), mime_type: "video/mp4", processing: { type: "static", fps: 4 } }];
    for (const [i, p] of (await smallPhotos(o.photos, o.tmp, 768)).entries()) parts.push({ type: "text", text: `Product photo ${i + 1}:` }, { type: "image", data: b64(p), mime_type: "image/jpeg", resolution: "low" });
    parts.push({ type: "text", text: `The video is a raw clip of a shop owner in India who talks to customers. ${text}` });
    const a = await once(o.cache, video, () => askGemini({ what: "watching the video", parts, schema: Analysis, memory: o.memory }));
    return { analysis: a.value.value, usage: a.value.usage, fromCache: false, by: "video", pictures: 0, tries, why: "" };
  } catch (e) { failed(e); }
  try {
    const s = await stills(small, end, o.tmp), photos = (await smallPhotos(o.photos, o.tmp, 448)).map((jpeg, i): Picture => ({ label: `Product photo ${i + 1}:`, jpeg }));
    const a = await once(o.cache, pictures, async (): Promise<Watched> => {
      const r = await askClaude({ what: `looking at ${s.pictures.length} pictures of the video`, schema: Analysis, system: PICTURES, text, pictures: [...s.pictures, ...photos], seconds: 60 + s.pictures.length });
      if (!r.value) throw new Plain(`Claude's look at the pictures could not be used. ${r.problems.join(" ")}`, { usage: [r.usage] });
      // Something can come into view up to one step before the picture in which it is seen.
      const wider = r.value.productVisible.map((v) => ({ ...v, start: Math.max(0, v.start - s.step / 2), end: v.end + s.step / 2 }));
      return { value: { ...r.value, productVisible: wider }, usage: r.usage };
    });
    return { analysis: a.value.value, usage: a.value.usage, fromCache: false, by: "pictures", pictures: s.pictures.length, tries, why: why.join("\n") };
  } catch (e) { failed(e); }
  return nobody();
}
