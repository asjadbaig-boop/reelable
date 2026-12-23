import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const hash = (...parts: (string | Uint8Array)[]) =>
  parts.reduce((h, p) => h.update(p).update("\0"), createHash("sha256")).digest("hex").slice(0, 24);

/** An answer that was remembered before, or null. */
export async function saved<T>(dir: string, id: string): Promise<T | null> {
  try { return JSON.parse(await readFile(path.join(dir, `${id}.json`), "utf8")); } catch { return null; }
}

/** Do paid work once and remember the answer, so the same question is never paid for twice. */
export async function once<T>(dir: string, id: string, work: () => Promise<T>): Promise<{ value: T; fromCache: boolean }> {
  const before = await saved<T>(dir, id);
  if (before !== null) return { value: before, fromCache: true };
  const value = await work();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${id}.json`), JSON.stringify(value, null, 2));
  return { value, fromCache: false };
}
