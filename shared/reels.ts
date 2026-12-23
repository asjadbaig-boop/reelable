// What the web app and the worker both need to know about a reel.
import { z } from "zod";

export const LIMITS = { videoBytes: 500 * 1024 * 1024, videoSeconds: 180, pictureBytes: 40 * 1024 * 1024, photos: 6, wordLetters: 60 };

const text = (max: number) => z.string().trim().max(max).default("");
/** Exactly what the owner typed. Empty = hidden in the reel. The same limits are in the database. */
export const Details = z.object({ businessName: text(80), phone: text(40), price: text(40), offer: text(80) });
export type Details = z.infer<typeof Details>;

/** `ready: false` = shown as "coming soon". The other two templates are Phase 6. */
export const TEMPLATES = [
  { id: "new_arrival", name: "New arrival", about: "Product, price and offer", ready: true },
  { id: "offer", name: "Offer", about: "Bold price, strong colour", ready: false },
  { id: "shop_intro", name: "Shop intro", about: "Calm, logo and address", ready: false },
] as const;

/** Every step with its share of the progress bar and its usual time in seconds, measured with a 30 second clip. */
export const STEPS = {
  files: { label: "Getting your files", from: 0, to: 4, seconds: 5 },
  listening: { label: "Listening to every word", from: 4, to: 16, seconds: 11 },
  // An older name, which a worker that is already running still knows.
  languages: { label: "Writing the English captions", from: 16, to: 26, seconds: 9 },
  watching: { label: "Watching the video", from: 26, to: 44, seconds: 20 },
  planning: { label: "Planning the edit", from: 44, to: 54, seconds: 11 },
  cutting: { label: "Cutting out the pauses", from: 54, to: 63, seconds: 8 },
  drawing: { label: "Drawing captions and graphics", from: 63, to: 92, seconds: 35 },
  saving: { label: "Saving your reel", from: 92, to: 100, seconds: 10 },
} as const;
export type Step = keyof typeof STEPS;
/** The steps of a new reel, and of a free re-render after corrections. */
export const FULL: Step[] = ["files", "listening", "languages", "watching", "planning", "cutting", "drawing", "saving"];
export const RERENDER: Step[] = ["files", "drawing", "saving"];
/** Overall progress in percent. `part` is how much of this step is done, from 0 to 1. */
export function percent(step: Step, part: number, job: "full" | "rerender"): number {
  const { from, to } = STEPS[step], k = Math.min(1, Math.max(0, part));
  if (job === "full") return Math.round(from + (to - from) * k);
  const [a, b] = step === "files" ? [0, 10] : step === "drawing" ? [10, 80] : [80, 100];
  return Math.round(a + (b - a) * k);
}

const VIDEO = { mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v" };
/** Logos are also shown in the browser, and most browsers cannot show HEIC. */
const LOGO = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const PICTURE = { ...LOGO, heic: "image/heic", heif: "image/heif" };
const KINDS: Record<"video" | "picture" | "logo", Record<string, string>> = { video: VIDEO, picture: PICTURE, logo: LOGO };
/** The ending for a file name in the bucket, or null when this kind of file is not accepted. Some phones send no ending, then the type decides. */
export function endingOf(kind: keyof typeof KINDS, name: string, type: string): string | null {
  const known = KINDS[kind], end = /\.(\w+)$/.exec(name)?.[1].toLowerCase() ?? "";
  return end in known ? end : Object.keys(known).find((k) => known[k] === type.toLowerCase()) ?? null;
}
export const typeOf = (ending: string): string => ({ ...VIDEO, ...PICTURE } as Record<string, string>)[ending] ?? "application/octet-stream";

/** Notes that start like this must be seen: the page shows them openly, above everything else. */
export const PLEASE_CHECK = "Please check: ";
/** Neither Google nor Claude could look at the video. */
export const NOT_WATCHED = `${PLEASE_CHECK}the AI services were too busy to look at this video, so the reel was made without that. If you said a sentence twice, both are still in it, and a graphic may cover something that you hold up.`;

export type Status = "uploading" | "queued" | "working" | "done" | "failed";
/** One line of the table `reels`. */
export type Reel = {
  id: string; owner_id: string; business_id: string | null; business_name: string; phone: string; price: string; offer: string;
  template: string; music_on: boolean;
  raw_key: string | null; logo_key: string | null; photo_keys: string[]; cut_key: string | null; before_key: string | null; reel_key: string | null; thumb_key: string | null;
  files_deleted_at: string | null; status: Status; job: "full" | "rerender"; step: Step | ""; progress: number; attempts: number; claim: string | null;
  submitted_at: string | null; finished_at: string | null; error: string; state: unknown; edit: unknown; texts: string[]; notes: string[]; music_credit: string;
  video_seconds: number | null; work_seconds: number | null; created_at: string;
};

/** One word on the reel page. `text` is the corrected text, `was` what the AI wrote. */
export type CaptionWord = { text: string; was: string; start: number; end: number; doubt: string; afterPause?: boolean; phrase?: number };
