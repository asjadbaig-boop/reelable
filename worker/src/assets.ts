import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { Brand } from "../../shared/plan.ts";
import { contrast, shopColor, toHex } from "./colors.ts";
import { ffmpeg, probe } from "./ffmpeg.ts";

export type Assets = { brand: Brand; logo: string | null; photos: string[]; music: string | null };
const PICTURE = /\.(png|jpe?g|webp)$/i;

async function files(dir: string, kind: RegExp) {
  if (!existsSync(dir)) return [];
  return (await readdir(dir)).filter((f) => kind.test(f) && !f.startsWith(".")).sort().map((f) => path.join(dir, f));
}

export async function readBrand(dir: string): Promise<Brand> {
  const file = path.join(dir, "brand.json");
  if (!existsSync(file)) return Brand.parse({});
  let json: unknown;
  try { json = JSON.parse(await readFile(file, "utf8")); } catch { throw new Error(`${file} is not correct JSON. Check commas and quotes.`); }
  const r = Brand.safeParse(json);
  if (!r.success) throw new Error(`${file}: ${z.prettifyError(r.error)}`);
  return r.data;
}

/** `chosen`: use only these product photos, by file name. Without it, all are used. */
export async function readAssets(dir: string, chosen: string[] = [], musicDir = path.join(dir, "music")): Promise<Assets> {
  const tracks = await files(musicDir, /\.(mp3|m4a|wav)$/i);
  // A track without a note about its licence is never used.
  const licensed = tracks.filter((t) => existsSync(t.replace(/\.\w+$/, ".txt")));
  for (const t of tracks) if (!licensed.includes(t)) console.log(`Music "${path.basename(t)}" has no licence note (.txt), so it is not used.`);
  let photos = await files(path.join(dir, "products"), PICTURE);
  if (chosen.length) photos = chosen.map((name) => {
    const found = photos.filter((p) => path.basename(p) === name || path.parse(p).name === name);
    if (found.length !== 1) throw new Error(`Product photo "${name}" was not found in ${path.join(dir, "products")}.`);
    return found[0];
  });
  return { brand: await readBrand(dir), logo: (await files(path.join(dir, "logo"), PICTURE))[0] ?? null,
    photos: photos.slice(0, 6), music: licensed[0] ?? null };
}

/** Cuts empty space around a logo, and finds the colour of the shop in it. The logo itself is not changed. `background` and `color` are null when the logo is a photo or see-through. */
export async function prepareLogo(input: string, output: string): Promise<{ width: number; height: number; background: string | null; color: string | null }> {
  const { width: w, height: h } = await probe(input);
  const { stdout: b } = await ffmpeg(["-i", input, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
  const at = (x: number, y: number) => b.subarray((y * w + x) * 4, (y * w + x) * 4 + 4);
  const corner = at(2, 2), clear = corner[3] < 20;
  const same = (p: Buffer) => clear ? p[3] < 20 : Math.abs(p[0] - corner[0]) + Math.abs(p[1] - corner[1]) + Math.abs(p[2] - corner[2]) < 60;
  const flat = [at(w - 3, 2), at(2, h - 3), at(w - 3, h - 3)].every(same);
  let l = w, t = h, r = -1, d = -1;
  if (flat) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!same(at(x, y))) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y); }
  const box = r < 0 ? { x: 0, y: 0, w, h } : (() => {
    const pad = Math.round(Math.max(r - l, d - t) * 0.09);
    const x = Math.max(0, l - pad), y = Math.max(0, t - pad);
    return { x, y, w: Math.min(w, r + pad) - x, h: Math.min(h, d + pad) - y };
  })();
  await ffmpeg(["-i", input, "-frames:v", "1", "-vf", `crop=${box.w}:${box.h}:${box.x}:${box.y}`, "-update", "1", output]);
  return { width: box.w, height: box.h, background: flat && !clear ? toHex(corner) : null, color: flat ? shopColor(b, clear ? null : [...corner]) : null };
}
/** Can a logo without its background be read on this colour? White letters cannot stand on white paper; such a logo keeps its own background. */
export async function readsOn(file: string, ground: string): Promise<boolean> {
  const { stdout: b } = await ffmpeg(["-i", file, "-frames:v", "1", "-vf", "scale=160:-2", "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
  let all = 0, good = 0;
  for (let i = 0; i < b.length; i += 4) if (b[i + 3] > 128) { all++; if (contrast(toHex(b.subarray(i, i + 3)), ground) >= 2) good++; }
  return good > all * 0.3;
}

export const saveJson = (file: string, v: unknown) => writeFile(file, JSON.stringify(v, null, 2) + "\n");
