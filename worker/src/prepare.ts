import { readFile } from "node:fs/promises";
import path from "node:path";
import { ffmpeg, FPS, probe, RATE, SAMPLES_PER_FRAME, type Probe } from "./ffmpeg.ts";
import { Plain } from "./plain.ts";

export type Prepared = {
  source: Probe;
  /** Upright, 30 fps, H.264, normal (SDR) colour, no sound. */
  video: string;
  width: number; height: number; frames: number;
  /** 48 kHz stereo samples, left/right interleaved, exactly as long as the video. */
  audio: Float32Array;
};

/** Brings any phone video to normal colours, also HDR. */
export function colourFilter(p: Probe): string {
  if (p.hdr) {
    // HDR phone video: to linear light, to the normal colour range, squeeze highlights, back to video.
    // 203 is the standard brightness of plain white in HDR video.
    return `zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,` +
      `tonemap=mobius:param=0.7:desat=0,zscale=t=bt709:m=bt709:r=tv`;
  }
  const from = ["smpte170m", "bt470bg"].includes(p.matrix) ? "in_color_matrix=bt601:" : "";
  return `scale=${from}out_color_matrix=bt709:out_range=tv`;
}

export async function prepare(input: string, tmp: string): Promise<Prepared> {
  const source = await probe(input);
  if (source.hdr) {
    const { stdout } = await ffmpeg(["-filters"]);
    if (!/ zscale /.test(stdout.toString()))
      throw new Plain("This is an HDR phone video and your FFmpeg cannot convert it. " +
        "Set FFMPEG_PATH in .env.local to the ffmpeg-full version (see .env.example).");
  }
  const video = path.join(tmp, "prepared.mp4");
  const pcm = path.join(tmp, "audio.f32");
  // FFmpeg applies the phone's rotation flag by itself. No side is kept larger than 1920.
  const vf = [
    "scale=w='trunc(iw*sar*min(1,1920/max(iw*sar,ih))/2)*2':h='trunc(ih*min(1,1920/max(iw*sar,ih))/2)*2'",
    "setsar=1", `fps=${FPS}:start_time=0`, colourFilter(source), "format=yuv420p",
  ].join(",");
  const args = ["-i", input, "-map", "0:v:0", "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast",
    "-crf", "14", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
    "-color_range", "tv", video];
  if (source.hasAudio) args.push("-map", "0:a:0", "-vn", "-af", "aresample=async=1:first_pts=0",
    "-ac", "2", "-ar", String(RATE), "-f", "f32le", pcm);
  await ffmpeg(args);

  const frames = await countFrames(video);
  const p = await probe(video);
  const audio = new Float32Array(frames * SAMPLES_PER_FRAME * 2);
  if (source.hasAudio) {
    const b = await readFile(pcm);
    const all = new Float32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4));
    audio.set(all.subarray(0, audio.length));
  }
  return { source, video, width: p.width, height: p.height, frames, audio };
}

async function countFrames(file: string): Promise<number> {
  const { stderr } = await ffmpeg(["-i", file, "-map", "0:v:0", "-c", "copy", "-f", "null", "-"]);
  const n = [...stderr.matchAll(/frame=\s*(\d+)/g)].at(-1);
  if (!n) throw new Error("Could not count video frames.");
  return Number(n[1]);
}
