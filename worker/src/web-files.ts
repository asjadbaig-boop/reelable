// Files only the web app needs: pictures from a phone made ready, the "before" video and the thumbnail.
import { copyFile, readFile, rm } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { ffmpeg, probe } from "./ffmpeg.ts";
import { Plain } from "./plain.ts";
import { colourFilter } from "./prepare.ts";

const MOST = 2000;
/** The colour profile of a PNG is packed, so its name cannot be seen from outside. */
function pngProfile(b: Buffer): Buffer {
  const at = b.indexOf("iCCP");
  if (at < 0) return Buffer.alloc(0);
  try { return inflateSync(b.subarray(b.indexOf(0, at + 4) + 2, at + 4 + b.readUInt32BE(at - 4))); } catch { return Buffer.alloc(0); }
}
const has = (b: Buffer, ...texts: string[]) => texts.some((t) => b.includes(t) || b.includes(Buffer.from(t, "utf16le").swap16()));

/**
 * Any picture (also HEIC) becomes one that every later step can read: upright, normal colours, at most 2000 pixels.
 * A file that is already like that is copied unchanged, so a logo keeps its exact colours. Returns the path: `base` plus an ending.
 */
export async function readyPicture(input: string, base: string, what: string): Promise<string> {
  const p = await probe(input).catch(() => null);
  if (!p) throw new Plain(`${what} could not be opened. Please make a new reel with another picture (JPG, PNG, WebP or HEIC).`);
  const bytes = await readFile(input), start = bytes.subarray(0, 512 * 1024);
  const kind = start.readUInt32BE(0) === 0x89504e47 ? "png" : start.readUInt16BE(0) === 0xffd8 ? "jpg" : start.toString("latin1", 8, 12) === "WEBP" ? "webp" : null;
  // iPhones save photos in "Display P3" colours. Read as normal colours they look pale.
  const wide = has(start, "Display P3") || (kind === "png" && has(pngProfile(bytes), "Display P3")), turned = has(start, "Exif", "eXIf");
  if (kind && !wide && !turned && Math.max(p.width, p.height) <= MOST) { await copyFile(input, `${base}.${kind}`); return `${base}.${kind}`; }
  const whole = `${base}-whole.png`, output = `${base}.png`;
  try {
    // In two steps, because FFmpeg joins the tiles of a HEIC photo by itself and then allows no other filter.
    await ffmpeg(["-i", input, "-frames:v", "1", "-update", "1", whole]);
    const colours = wide ? "format=gbrap,zscale=pin=smpte432:tin=iec61966-2-1:min=gbr:rin=full:p=bt709:t=iec61966-2-1:m=gbr:r=full," : "";
    await ffmpeg(["-i", whole, "-frames:v", "1", "-vf", `scale='min(${MOST},iw)':'min(${MOST},ih)':force_original_aspect_ratio=decrease:flags=lanczos,${colours}format=rgba`, "-update", "1", output]);
  } finally { await rm(whole, { force: true }); }
  return output;
}

/** The raw video, small and in a form every browser can play. */
export async function beforeVideo(input: string, output: string) {
  await ffmpeg(["-i", input, "-map", "0:v:0", "-map", "0:a:0?", "-vf", `scale='if(gt(iw,ih),min(1280,iw),min(720,iw))':-2,fps=30,${colourFilter(await probe(input))},format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "25", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-ac", "2", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", output]);
}

/** The finished reel for watching in the app. It is much smaller, so it starts at once on mobile data. Share and Download take the full one. */
export const lightVersion = (reel: string, output: string) => ffmpeg(["-i", reel, "-vf", "scale=720:-2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", output]);

/** A picture from the title at the start. */
export const thumbnail = (reel: string, output: string) => ffmpeg(["-ss", "1.2", "-i", reel, "-frames:v", "1", "-vf", "scale=540:-2", "-update", "1", "-q:v", "4", output]);
