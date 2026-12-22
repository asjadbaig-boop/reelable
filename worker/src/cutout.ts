// Takes a plain background away from a picture, on this computer, without AI.
import { ffmpeg, probe } from "./ffmpeg.ts";

export type Cutout = { width: number; height: number };
export type Pixels = { data: Uint8Array; w: number; h: number };

/**
 * Works from the edges inwards, so white parts inside the product stay. Returns null when the background
 * is not plain or the result does not look clean; then the whole photo is shown on a card instead.
 */
export function cutPixels({ data, w, h }: Pixels): { data: Uint8Array; box: { x: number; y: number; w: number; h: number } } | null {
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) edge.push(y * w, y * w + w - 1);
  const mid = (c: number) => { const a = edge.map((i) => data[i * 4 + c]).sort((p, q) => p - q); return a[a.length >> 1]; };
  const bg = [mid(0), mid(1), mid(2)];
  const far = (i: number) => Math.max(Math.abs(data[i * 4] - bg[0]), Math.abs(data[i * 4 + 1] - bg[1]), Math.abs(data[i * 4 + 2] - bg[2]));
  const LIMIT = 13;
  if (edge.filter((i) => far(i) < LIMIT).length < edge.length * 0.85) return null;

  const out = new Uint8Array(w * h), queue = edge.filter((i) => far(i) < LIMIT);
  for (const i of queue) out[i] = 1;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < w * h && !out[j] && far(j) < LIMIT) { out[j] = 1; queue.push(j); }
  }
  // Only the biggest piece is the product; loose specks go.
  const label = new Int32Array(w * h), sizes = [0];
  for (let s = 0; s < w * h; s++) {
    if (out[s] || label[s]) continue;
    const id = sizes.length, stack = [s]; label[s] = id; let n = 0;
    while (stack.length) {
      const i = stack.pop()!, x = i % w; n++;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (j >= 0 && j < w * h && !out[j] && !label[j]) { label[j] = id; stack.push(j); }
    }
    sizes.push(n);
  }
  const total = sizes.reduce((a, b) => a + b, 0), keep = sizes.map((n) => n > total * 0.02);
  if (total < w * h * 0.02 || total > w * h * 0.94) return null;

  const res = new Uint8Array(w * h * 4);
  let l = w, t = h, r = -1, b = -1;
  for (let i = 0; i < w * h; i++) {
    if (out[i] || !keep[label[i]]) continue;
    const x = i % w, y = (i - x) / w;
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < w && Y < h && out[Y * w + X]) { near = true; break; }
    }
    // Edge pixels are part background: make them partly see-through and take the background colour out.
    const a = near ? Math.min(1, Math.max(0, (far(i) - LIMIT * 0.6) / 62)) : 1;
    if (a < 0.04) continue;
    for (let c = 0; c < 3; c++) res[i * 4 + c] = Math.min(255, Math.max(0, Math.round((data[i * 4 + c] - (1 - a) * bg[c]) / a)));
    res[i * 4 + 3] = Math.round(a * 255);
    l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
  }
  return r < 0 ? null : { data: res, box: { x: l, y: t, w: r - l + 1, h: b - t + 1 } };
}

/** Writes a see-through PNG, cropped to the product. Null: not possible cleanly. */
export async function cutOut(input: string, output: string, tmpRaw: string, size = 1200): Promise<Cutout | null> {
  const p = await probe(input), k = Math.max(1, size / Math.max(p.width, p.height));
  const w = Math.round(p.width * k), h = Math.round(p.height * k);
  const { stdout } = await ffmpeg(["-i", input, "-frames:v", "1", "-vf", `scale=${w}:${h}:flags=lanczos`, "-f", "rawvideo", "-pix_fmt", "rgba", "-"]);
  const cut = cutPixels({ data: stdout, w, h });
  if (!cut) return null;
  const { writeFile } = await import("node:fs/promises");
  await writeFile(tmpRaw, cut.data);
  const { x, y, w: bw, h: bh } = cut.box;
  await ffmpeg(["-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${w}x${h}`, "-i", tmpRaw, "-frames:v", "1", "-vf", `crop=${bw}:${bh}:${x}:${y}`, "-update", "1", output]);
  return { width: bw, height: bh };
}
