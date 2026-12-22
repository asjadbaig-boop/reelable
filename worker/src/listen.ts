import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Range } from "./ranges.ts";
import { mockTranscript, transcribe, type Mode, type Transcript } from "./sarvam.ts";

/** Transcribe once and remember it, so running the same clip again costs nothing. */
export async function listenOnce(
  audio: Float32Array, chunks: Range[], cacheDir: string, o: { mode: Mode; language: string },
  speech: Range[] = chunks,
  /** Set when only one part of the clip is sent, so each part is remembered separately. */
  part?: Range,
): Promise<Transcript & { fromCache: boolean }> {
  if (process.env.MOCK_AI === "true") return { ...mockTranscript(speech, o), fromCache: false };
  const model = process.env.SARVAM_MODEL || "saaras:v4";
  const id = createHash("sha256").update(new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength))
    .update(JSON.stringify([model, o.mode, o.language, ...(part ? [part] : [])])).digest("hex").slice(0, 24);
  const file = path.join(cacheDir, `${id}.json`);
  try { return { ...JSON.parse(await readFile(file, "utf8")), fromCache: true }; } catch { /* not there yet */ }
  const t = await transcribe(audio, chunks, o);
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, JSON.stringify(t, null, 2));
  return { ...t, fromCache: false };
}
