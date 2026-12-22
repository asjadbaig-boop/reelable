// Compares Sarvam settings on one clip, so we can choose by reading instead of guessing.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PRESETS } from "./cut.ts";
import { listenOnce } from "./listen.ts";
import { prepare } from "./prepare.ts";
import type { Mode } from "./sarvam.ts";
import { findSpeech } from "./speech.ts";
import { chunkSpeech } from "./transcript.ts";
import { FPS } from "./ffmpeg.ts";
import { sarvamCostInr } from "../../shared/prices.ts";

const root = path.join(import.meta.dirname, "../..");
const envFile = path.join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);

async function main() {
  const input = process.argv[2];
  if (!input || !existsSync(input)) throw new Error('Use: npm run sarvam-test -- "test-clips/<file>"');
  if (!process.env.SARVAM_API_KEY) throw new Error("No Sarvam key found. Put SARVAM_API_KEY in .env.local.");
  process.env.MOCK_AI = "false"; // This command only makes sense with the real service.
  const tmp = await mkdtemp(path.join(os.tmpdir(), "reel-sarvam-"));
  try {
    const p = await prepare(input, tmp);
    const v = await findSpeech(p.audio, PRESETS.normal);
    const chunks = chunkSpeech([...v.speech, ...v.unsure], p.frames / FPS);
    if (chunks.length === 0) throw new Error("No speech found in this clip.");
    const cost = sarvamCostInr(chunks.map((c) => c.end - c.start));
    console.log(`6 tests, about Rs ${(cost * 6).toFixed(2)} in total. Results are remembered, so repeats are free.\n`);
    const lines = [`# Sarvam test: ${path.basename(input)}`, ""];
    for (const mode of ["translit", "codemix"] as Mode[]) for (const language of ["unknown", "od-IN", "hi-IN"]) {
      const title = `${mode === "translit" ? "English letters" : "Native script"}, language ${language === "unknown" ? "automatic" : language}`;
      const t = await listenOnce(p.audio, chunks, path.join(root, "out/cache"), { mode, language });
      const found = language === "unknown" ? ` (heard ${t.language}, sure ${Math.round((t.languageProbability ?? 0) * 100)}%)` : "";
      console.log(`${title}${found}\n  ${t.text}\n`);
      lines.push(`## ${title}${found}`, "", t.text, "",
        t.words.map((w) => `${w.start.toFixed(2)} ${w.text}`).join(" | "), "");
    }
    await mkdir(path.join(root, "out"), { recursive: true });
    const file = path.join(root, "out", "sarvam-test.md");
    await writeFile(file, lines.join("\n"));
    console.log(`Saved to ${path.relative(process.cwd(), file)}`);
  } finally { await rm(tmp, { recursive: true, force: true }); }
}
main().catch((e) => { console.error(`\nStopped: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; });
