import path from "node:path";
import ort from "onnxruntime-node";
import { ffmpeg } from "./ffmpeg.ts";

const SIZE = 640;
export const FACE_FPS = 3;
const MODEL = path.join(import.meta.dirname, "../assets/models/yunet.onnx");

/** Face centre as a fraction of the picture (0..1). */
export type FacePoint = { t: number; x: number; y: number; w?: number; h?: number };

/** Find the main face a few times per second with a small local model. */
export async function findFaces(video: string, width: number, height: number, fps = FACE_FPS, signal?: AbortSignal): Promise<FacePoint[]> {
  const session = await ort.InferenceSession.create(MODEL, { logSeverityLevel: 3 });
  const scale = SIZE / Math.max(width, height);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const bytes = w * h * 3;
  const points: FacePoint[] = [];
  let index = 0, held: Buffer = Buffer.alloc(0);
  let work: Promise<void> = Promise.resolve();

  const detect = async (frame: Buffer, t: number) => {
    const x = new Float32Array(3 * SIZE * SIZE); // blue, green, red planes; unused area stays black
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
      const s = (r * w + c) * 3, d = r * SIZE + c;
      x[d] = frame[s]; x[SIZE * SIZE + d] = frame[s + 1]; x[2 * SIZE * SIZE + d] = frame[s + 2];
    }
    const out = await session.run({ input: new ort.Tensor("float32", x, [1, 3, SIZE, SIZE]) });
    let best = 0, face: FacePoint | null = null;
    for (const stride of [8, 16, 32]) {
      const cls = out[`cls_${stride}`].data as Float32Array;
      const obj = out[`obj_${stride}`].data as Float32Array;
      const box = out[`bbox_${stride}`].data as Float32Array;
      const cols = SIZE / stride;
      for (let i = 0; i < cls.length; i++) {
        const score = Math.sqrt(Math.max(0, cls[i]) * Math.max(0, obj[i]));
        if (score < 0.7) continue;
        const bw = Math.exp(box[i * 4 + 2]) * stride, bh = Math.exp(box[i * 4 + 3]) * stride;
        const rank = score * Math.sqrt(bw * bh); // the biggest clear face is the speaker
        if (rank <= best) continue;
        best = rank;
        face = {
          t, x: ((i % cols) + box[i * 4]) * stride / w,
          y: (Math.floor(i / cols) + box[i * 4 + 1]) * stride / h, w: bw / w, h: bh / h,
        };
      }
    }
    if (face) points.push(face);
  };

  await ffmpeg(["-loglevel", "error", "-i", video, "-vf", `fps=${fps}:round=down,scale=${w}:${h}`,
    "-pix_fmt", "bgr24", "-f", "rawvideo", "-"], (chunk) => {
    held = Buffer.concat([held, chunk]);
    while (held.length >= bytes) {
      const frame = Buffer.from(held.subarray(0, bytes));
      held = held.subarray(bytes);
      const t = index++ / fps;
      work = work.then(() => detect(frame, t));
    }
  }, signal);
  await work;
  return points;
}

/** Smooth the face path so the picture glides instead of shaking. */
export function smoothPath(points: FacePoint[], window = 1): FacePoint[] {
  return points.map((p) => {
    let sx = 0, sy = 0, sw = 0;
    for (const q of points) {
      const w = 1 - Math.abs(q.t - p.t) / window;
      if (w > 0) { sx += q.x * w; sy += q.y * w; sw += w; }
    }
    return { t: p.t, x: sx / sw, y: sy / sw };
  });
}
