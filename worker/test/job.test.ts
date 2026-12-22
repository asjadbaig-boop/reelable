import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { endJob, settingsFor, TMP } from "../src/job.ts";

test("a job never sees the keys of the database or the bucket, and corrections see no AI key", () => {
  const all = { PATH: "/bin", MOCK_AI: "", SARVAM_API_KEY: "a", GEMINI_API_KEY: "b", ANTHROPIC_API_KEY: "c", GEMINI_MODEL: "m", SUPABASE_SECRET_KEY: "d", NEXT_PUBLIC_SUPABASE_URL: "e", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "f", R2_SECRET_ACCESS_KEY: "g", R2_BUCKET: "h" };
  assert.deepEqual(Object.keys(settingsFor("full", all)).sort(), ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GEMINI_MODEL", "MOCK_AI", "PATH", "SARVAM_API_KEY"]);
  assert.deepEqual(Object.keys(settingsFor("rerender", all)).sort(), ["GEMINI_MODEL", "MOCK_AI", "PATH"]);
});

test("ending a job also ends a program that left its group, like the Chrome of Remotion", async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), `${TMP}test-`)), sleep = "setTimeout(() => {}, 30000)";
  const job = spawn(process.execPath, ["-e", sleep], { detached: true, stdio: "ignore" });
  const chrome = spawn(process.execPath, ["-e", sleep, "--", `--user-data-dir=${tmp}/profile`], { detached: true, stdio: "ignore" });
  const other = spawn(process.execPath, ["-e", sleep, "--", "--user-data-dir=/somewhere/else"], { detached: true, stdio: "ignore" });
  try {
    const ends = Promise.all([once(job, "exit"), once(chrome, "exit")]);
    await Promise.all([job, chrome, other].map((p) => p.pid ? null : once(p, "spawn")));
    endJob(job.pid!, tmp);
    await ends;
    assert.equal(other.exitCode, null); assert.equal(other.signalCode, null);
  } finally { for (const p of [job, chrome, other]) p.kill("SIGKILL"); await rm(tmp, { recursive: true, force: true }); }
});
