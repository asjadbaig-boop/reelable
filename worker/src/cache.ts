import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const hash = (...parts: (string | Uint8Array)[]) =>
  parts.reduce((h, p) => h.update(p).update("\0"), createHash("sha256")).digest("hex").slice(0, 24);

/** Do paid work once and remember the answer, so the same question is never paid for twice. */
export async function once<T>(dir: string, id: string, work: () => Promise<T>): Promise<{ value: T; fromCache: boolean }> {
  const file = path.join(dir, `${id}.json`);
  try { return { value: JSON.parse(await readFile(file, "utf8")), fromCache: true }; } catch { /* not there yet */ }
  const value = await work();
  await mkdir(dir, { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2));
  return { value, fromCache: false };
}
