import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import { ffmpeg } from "./ffmpeg.ts";
import type { Page } from "./pages.ts";

const ENTRY = path.join(import.meta.dirname, "../remotion/index.tsx");

/** Draw captions over a finished cut video. With `still`, only one picture is made (for checks). */
export async function renderCaptions(o: {
  video: string | null; frames: number; pages: Page[]; output: string; still?: number;
}) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-captions-"));
  try {
    const publicDir = path.join(tmp, "public"), name = "cut.mp4";
    await mkdir(publicDir);
    if (o.video) await copyFile(o.video, path.join(publicDir, name));
    const serveUrl = await bundle({ entryPoint: ENTRY, publicDir, outDir: path.join(tmp, "bundle") });
    const inputProps = { video: o.video ? name : null, frames: o.frames, pages: o.pages, accent: "#FFD60A" };
    const composition = await selectComposition({ serveUrl, id: "Reel", inputProps });
    if (o.still !== undefined) {
      await renderStill({ serveUrl, composition, inputProps, output: o.output, frame: o.still });
      return;
    }
    const silent = path.join(tmp, "silent.mp4");
    await renderMedia({ serveUrl, composition, inputProps, codec: "h264", crf: 18, muted: true,
      pixelFormat: "yuv420p", colorSpace: "bt709", outputLocation: silent });
    // The sound is copied from the cut video untouched.
    await ffmpeg(["-i", silent, "-i", o.video!, "-map", "0:v", "-map", "1:a", "-c", "copy",
      "-movflags", "+faststart", o.output]);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
