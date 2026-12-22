import { ffmpeg, RATE } from "./ffmpeg.ts";
import type { Edit } from "../../shared/plan.ts";

const loudness = async (args: string[]) => {
  const { stderr } = await ffmpeg([...args, "-af", "loudnorm=print_format=json", "-f", "null", "-"]);
  const v = Number(/"input_i"\s*:\s*"([^"]+)"/.exec(stderr)?.[1]);
  if (!Number.isFinite(v)) throw new Error("Could not measure the music.");
  return v;
};

/** Voice, plus quiet music that rises on the end card and fades out at the end. */
export async function mixSound(o: { voice: string; speechEnd: number; total: number; music: Edit["music"] | null; output: string }) {
  const pad = `apad=whole_dur=${o.total},atrim=0:${o.total}`;
  const out = ["-c:a", "aac", "-b:a", "192k", "-ar", String(RATE), "-t", String(o.total), o.output];
  if (!o.music) { await ffmpeg(["-i", o.voice, "-map", "0:a", "-af", pad, ...out]); return; }
  const m = o.music, cut = ["-stream_loop", "-1", "-ss", String(m.startSeconds), "-t", String(o.total), "-i", m.file];
  const now = await loudness(cut);
  const gain = (target: number) => (10 ** ((target - now) / 20)).toFixed(5);
  const low = gain(m.underSpeech), high = gain(m.endCard), a = o.speechEnd - 0.1, b = o.speechEnd + 0.5;
  const volume = `volume='if(lt(t,${a}),${low},if(gt(t,${b}),${high},${low}+(${high}-${low})*(t-${a})/${(b - a).toFixed(3)}))':eval=frame`;
  await ffmpeg(["-i", o.voice, ...cut, "-filter_complex",
    `[0:a]${pad}[v];[1:a]aresample=${RATE},aformat=channel_layouts=stereo,${volume},afade=t=in:d=0.3,afade=t=out:st=${o.total - 1.5}:d=1.5[m];` +
    `[v][m]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.8:level=0:latency=1[a]`, "-map", "[a]", ...out]);
}
