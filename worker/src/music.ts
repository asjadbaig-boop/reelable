import { readFile } from "node:fs/promises";
import { ffmpeg, RATE } from "./ffmpeg.ts";
import type { Edit } from "../../shared/plan.ts";

/** The text that must go into the Instagram caption: in the licence note next to the track, the lines after "... credit ...:". */
export async function creditFor(track: string): Promise<string> {
  const lines = (await readFile(track.replace(/\.\w+$/, ".txt"), "utf8").catch(() => "")).split(/\r?\n/).map((l) => l.trim());
  const at = lines.findIndex((l) => /credit.*:$/i.test(l));
  if (at < 0) return "";
  const text = lines.slice(at + 1), first = text.findIndex(Boolean), rest = text.slice(first), end = rest.indexOf("");
  return first < 0 ? "" : rest.slice(0, end < 0 ? undefined : end).join("\n");
}

const loudness = async (args: string[]) => {
  const { stderr } = await ffmpeg([...args, "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const v = Number(/"input_i"\s*:\s*"([^"]+)"/.exec(stderr)?.[1]);
  if (!Number.isFinite(v)) throw new Error("Could not measure the music.");
  return v;
};

/** Voice, plus quiet music that rises on the end card, plus small effects (a raw mono file of 32-bit numbers). */
export async function mixSound(o: { voice: string; speechEnd: number; total: number; music: Edit["music"] | null; effects: { file: string; volume: number } | null; output: string }) {
  const inputs = ["-i", o.voice], parts = [`[0:a]apad=whole_dur=${o.total},atrim=0:${o.total}[v]`], names = ["[v]"];
  if (o.music) {
    const m = o.music, cut = ["-stream_loop", "-1", "-ss", String(m.startSeconds), "-t", String(o.total), "-i", m.file];
    const now = await loudness(cut);
    const gain = (target: number) => (10 ** ((target - now) / 20)).toFixed(5);
    const low = gain(m.underSpeech), high = gain(m.endCard), a = o.speechEnd - 0.1, b = o.speechEnd + 0.5;
    const volume = `volume='if(lt(t,${a}),${low},if(gt(t,${b}),${high},${low}+(${high}-${low})*(t-${a})/${(b - a).toFixed(3)}))':eval=frame`;
    inputs.push(...cut);
    parts.push(`[1:a]aresample=${RATE},aformat=channel_layouts=stereo,${volume},afade=t=in:d=0.3,afade=t=out:st=${o.total - 1.5}:d=1.5[m]`); names.push("[m]");
  }
  if (o.effects) {
    inputs.push("-f", "f32le", "-ar", String(RATE), "-ac", "1", "-i", o.effects.file);
    parts.push(`[${names.length}:a]aformat=channel_layouts=stereo,volume=${o.effects.volume}[e]`); names.push("[e]");
  }
  await ffmpeg([...inputs, "-filter_complex", `${parts.join(";")};${names.join("")}amix=inputs=${names.length}:normalize=0:duration=first,alimiter=limit=0.8:level=0:latency=1[a]`,
    "-map", "[a]", "-c:a", "aac", "-b:a", "192k", "-ar", String(RATE), "-t", String(o.total), o.output]);
}
