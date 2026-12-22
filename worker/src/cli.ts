import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { cutVideo, PRESETS, type Settings } from "./cut.ts";
import { renderCaptions } from "./captions.ts";
import { writeFile } from "node:fs/promises";
import { listenOnce } from "./listen.ts";
import { makePages } from "../../shared/pages.ts";
import type { Range } from "./ranges.ts";
import type { Mode } from "./sarvam.ts";

const root = path.join(import.meta.dirname, "../..");
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

const HELP = `Remove pauses and make a 1080x1920 video.

  npm run cut -- test-clips/<file> [options]
  npm run captions -- test-clips/<file> [options]   also adds captions (uses Sarvam)

  --preset <gentle|normal|tight>  starting point (default normal)
  --min-silence <seconds>         only remove pauses longer than this (normal: 0.5)
  --padding <seconds>             quiet time kept around speech (normal: 0.12)
  --speech-threshold <0-1>        lower keeps more, higher cuts more (normal: 0.5)
  --noise-level <dB>              background level, e.g. -50 (default: measured from the clip)
  --noise-margin <dB>             sound this far above background is protected (normal: 6)
  --punch <1-1.3>                 zoom on every second part, 1 turns it off (default 1.06)
  --denoise <0-30>                noise reduction in dB, 0 turns it off (default 9)
  --loudness <LUFS>               target volume (default -16)
  --remove <start-end,...>        also remove these parts, in seconds, e.g. 3.2-4.5
  --name <text>                   name of the output files

Captions:
  --language <auto|hindi|odia|english>   spoken language (default auto)
  --script <english|native|exact>        caption letters (default english)
                                         exact: own script, word for word, numbers as spoken`;

function number(name: string, text: string | undefined, fallback: number, min: number, max: number) {
  if (text === undefined || text === "") return fallback;
  const n = Number(text);
  if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${name} must be a number from ${min} to ${max}.`);
  return n;
}

function extraRanges(text: string | undefined): Range[] {
  return (text ?? "").split(",").filter(Boolean).map((part) => {
    const m = /^\s*([\d.]+)-([\d.]+)\s*$/.exec(part);
    if (!m || Number(m[2]) <= Number(m[1])) throw new Error(`--remove: "${part}" should look like 3.2-4.5`);
    return { start: Number(m[1]), end: Number(m[2]) };
  });
}

async function main() {
  const text = { type: "string" } as const;
  const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
    preset: text, "min-silence": text, padding: text, "speech-threshold": text, "noise-level": text,
    "noise-margin": text, denoise: text, language: text, script: text, captions: { type: "boolean" }, punch: text, loudness: text, remove: text, name: text, help: { type: "boolean" },
  } });
  if (v.help || positionals.length !== 1) { console.log(HELP); process.exitCode = v.help ? 0 : 1; return; }
  const input = path.resolve(positionals[0]);
  if (!existsSync(input)) throw new Error(`File not found: ${positionals[0]} (put quotes around names with spaces)`);

  const presetName = v.preset ?? "normal";
  const base = PRESETS[presetName];
  if (!base) throw new Error("--preset must be gentle, normal or tight.");
  // .env.local changes the normal preset only; options typed here always win.
  const env = presetName === "normal" ? process.env : {};
  const noise = v["noise-level"] ?? env.SILENCE_NOISE_DB;
  const settings: Settings = {
    ...base,
    minSilence: number("--min-silence", v["min-silence"] ?? env.SILENCE_MIN_SECONDS, base.minSilence, 0.1, 60),
    padding: number("--padding", v.padding ?? env.SILENCE_PADDING_SECONDS, base.padding, 0, 2),
    speechThreshold: number("--speech-threshold", v["speech-threshold"], base.speechThreshold, 0.05, 0.95),
    noiseMargin: number("--noise-margin", v["noise-margin"], base.noiseMargin, 0, 40),
    noiseLevel: noise ? number("--noise-level", noise, 0, -90, 0) : null,
    punch: number("--punch", v.punch, base.punch, 1, 1.3),
    denoise: number("--denoise", v.denoise, base.denoise, 0, 30),
    loudness: number("--loudness", v.loudness, base.loudness, -30, -9),
  };
  const stem = (v.name ?? `${path.parse(input).name}-${presetName}${v.captions && process.env.MOCK_AI === "true" ? "-MOCK" : ""}`)
    .normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "video";

  const languages: Record<string, string> = { auto: "unknown", hindi: "hi-IN", odia: "od-IN", english: "en-IN" };
  const language = languages[v.language ?? "auto"];
  if (!language) throw new Error("--language must be auto, hindi, odia or english.");
  const script = v.script ?? "english";
  const mode = ({ english: "translit", native: "codemix", exact: "verbatim" } as Record<string, Mode>)[script];
  if (!mode) throw new Error("--script must be english, native or exact.");
  const mock = process.env.MOCK_AI === "true";
  if (v.captions && !mock && !process.env.SARVAM_API_KEY)
    throw new Error("No Sarvam key found. Put SARVAM_API_KEY in .env.local, or set MOCK_AI=true to try with sample words.");

  console.log(`Working on ${path.basename(input)} (${presetName}) ...`);
  const { report: r, output, voice, transcript, words, frames } = await cutVideo(input, path.join(root, "out", stem), settings, extraRanges(v.remove),
    v.captions ? (audio, chunks, speech) => listenOnce(audio, chunks, path.join(root, "out/cache"),
      { mode, language }, speech) : undefined);
  if (r.sound.noisyClip) console.log("Note: the room is almost as loud as the voice, so cuts are extra careful.");
  const s = (n: number) => n.toFixed(2) + " s";
  if (voice.speech.length === 0) console.log("Note: no speech was found, so nothing was removed as a pause.");
  console.log(`\nBefore:  ${s(r.durationBefore)}\nAfter:   ${s(r.durationAfter)}`);
  console.log(`Background noise ${r.sound.backgroundDb.toFixed(0)} dB, speech ${r.sound.speechDb.toFixed(0)} dB, volume changed by ${r.sound.volumeChangeDb.toFixed(0)} dB`);
  console.log(`\nRemoved ${r.removed.length} part(s):`);
  for (const x of r.removed) console.log(`  ${s(x.start).padStart(9)}  to ${s(x.end).padStart(9)}   (${s(x.length)})`);
  console.log(`\nTook ${s(r.processingSeconds)}\nVideo:   ${path.relative(process.cwd(), output)}\nDetails: ${path.relative(process.cwd(), output.replace(/mp4$/, "json"))}`);
  if (!v.captions) return;

  const started = performance.now();
  if (!transcript || words.length === 0) { console.log("\nNo words were found, so there are no captions."); return; }
  const base2 = path.join(root, "out", `${stem}-captions`);
  await writeFile(`${base2}.json`, JSON.stringify({ ...transcript, wordsAfterCut: words }, null, 2) + "\n");
  await renderCaptions({ video: output, frames, pages: makePages(words), output: `${base2}.mp4` });
  const paid = mock ? "sample words, not what was said" : "fromCache" in transcript && transcript.fromCache
    ? "saved transcript, Rs 0" : `Sarvam, about Rs ${transcript.costInr.toFixed(2)}`;
  console.log(`\nCaptions: ${words.length} words (${paid})\n  ${words.map((w) => w.text).join(" ")}`);
  console.log(`Took ${s((performance.now() - started) / 1000)} more\nVideo:   ${path.relative(process.cwd(), base2)}.mp4`);
}

main().catch((e) => { console.error(`\nStopped: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; });
