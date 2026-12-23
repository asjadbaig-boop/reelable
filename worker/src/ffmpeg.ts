import { spawn } from "node:child_process";

export const FPS = 30;
export const RATE = 48000;
export const SAMPLES_PER_FRAME = RATE / FPS;
/** Remotion's settings for a finished video. "veryfast" saves time; the lower crf (better picture) makes up for it. */
export const FINISHED = { codec: "h264", x264Preset: "veryfast", crf: 16, muted: true, pixelFormat: "yuv420p", colorSpace: "bt709" } as const;

const ffmpegPath = () => process.env.FFMPEG_PATH || "ffmpeg";
const ffprobePath = () => process.env.FFPROBE_PATH || "ffprobe";

/** Run a program. `onData` receives stdout as it arrives; otherwise stdout is returned. `signal` stops it in the middle. */
export function run(cmd: string, args: string[], onData?: (b: Buffer) => void, signal?: AbortSignal) {
  return new Promise<{ stdout: Buffer; stderr: string }>((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], signal, killSignal: "SIGKILL" });
    const out: Buffer[] = [];
    let err = "";
    p.stdout.on("data", (b: Buffer) => (onData ? onData(b) : out.push(b)));
    p.stderr.on("data", (b: Buffer) => { err = (err + b).slice(-200_000); });
    p.on("error", (e: NodeJS.ErrnoException) => {
      if (e.code === "ENOENT") reject(new Error(`Could not find "${cmd}". Install FFmpeg or set FFMPEG_PATH and FFPROBE_PATH in .env.local.`));
      // Stopped on purpose: "close" follows as soon as the program is really gone.
      else if (!signal?.aborted) reject(e);
    });
    p.on("close", (code) => code === 0
      ? resolve({ stdout: Buffer.concat(out), stderr: err })
      : reject(signal?.aborted ? signal.reason : new Error(`${cmd} failed (${code}):\n${err.trim().split("\n").slice(-12).join("\n")}`)));
  });
}

export const ffmpeg = (args: string[], onData?: (b: Buffer) => void, signal?: AbortSignal) =>
  run(ffmpegPath(), ["-hide_banner", "-nostdin", "-y", ...args], onData, signal);

export type Probe = {
  width: number; height: number; rotation: number; fps: number; codec: string; pixFmt: string;
  hdr: "HLG" | "PQ" | null; matrix: string; duration: number; hasAudio: boolean;
};

export async function probe(file: string): Promise<Probe> {
  const { stdout } = await run(ffprobePath(),
    ["-v", "error", "-show_format", "-show_streams", "-of", "json", file]);
  const j = JSON.parse(stdout.toString());
  const v = j.streams.find((s: any) => s.codec_type === "video" && !s.disposition?.attached_pic);
  if (!v) throw new Error("This file has no video in it.");
  const [n, d] = String(v.avg_frame_rate).split("/").map(Number);
  const rotation = Number(v.side_data_list?.find((s: any) => s.rotation !== undefined)?.rotation ?? 0);
  return {
    width: v.width, height: v.height, rotation, fps: d ? n / d : 0,
    codec: v.codec_name, pixFmt: v.pix_fmt,
    hdr: v.color_transfer === "arib-std-b67" ? "HLG" : v.color_transfer === "smpte2084" ? "PQ" : null,
    matrix: v.color_space ?? "unknown",
    duration: Number(j.format.duration ?? v.duration ?? 0),
    hasAudio: j.streams.some((s: any) => s.codec_type === "audio"),
  };
}
