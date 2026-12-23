// What the web app and the worker both need to know about a reel.
import { z } from "zod";

export const LIMITS = { videoBytes: 500 * 1024 * 1024, videoSeconds: 180, pictureBytes: 40 * 1024 * 1024, photos: 6, wordLetters: 60 };

const text = (max: number) => z.string().trim().max(max).default("");
/** Exactly what the owner typed. Empty = hidden in the reel. The same limits are in the database. */
export const Details = z.object({ businessName: text(80), phone: text(40), address: text(120), price: text(40), offer: text(80) });
export type Details = z.infer<typeof Details>;

/** The looks a reel can have. All three are drawn from the same plan, so changing the template of a finished reel costs nothing. */
export const TEMPLATES = [
  { id: "new_arrival", name: "New arrival", about: "Clean and light, for a new product" },
  { id: "offer", name: "Offer", about: "Price and offer large, fast cuts" },
  { id: "shop_intro", name: "Shop intro", about: "Warm and calm, for your shop" },
] as const;
export type Template = (typeof TEMPLATES)[number]["id"];
export const TEMPLATE_IDS = TEMPLATES.map((t) => t.id) as [Template, ...Template[]];
export const templateName = (id: string) => TEMPLATES.find((t) => t.id === id)?.name ?? "";
/** What a template lives from, when the owner has left exactly that empty. A hint, never a reason to stop. */
export function emptyFor(template: Template, d: Pick<Details, "businessName" | "phone" | "address" | "price" | "offer">): string {
  const has = (...all: string[]) => all.some((t) => t.trim());
  if (template === "offer" && !has(d.price, d.offer)) return "Offer shows price and offer very large, but both are empty.";
  if (template === "shop_intro" && !has(d.businessName)) return "Shop intro starts with the name of your shop, but it is empty.";
  if (template === "shop_intro" && !has(d.phone, d.address)) return "Shop intro ends with your address and phone, but both are empty.";
  return "";
}

/** Every step with its usual time: `seconds`, and `each` more for every second of the video. Measured on the owner's Mac, see "How long it takes" in PROJECT.md. */
export const STEPS = {
  files: { label: "Getting your files", seconds: 3, each: 0.25 },
  listening: { label: "Listening to every word", seconds: 4, each: 0.27 },
  // An older name, which a worker that is already running still knows.
  languages: { label: "Writing the English captions", seconds: 5, each: 0.1 },
  watching: { label: "Watching the video", seconds: 5, each: 0 },
  planning: { label: "Planning the edit", seconds: 9, each: 0 },
  cutting: { label: "Cutting out the pauses", seconds: 2, each: 0.07 },
  drawing: { label: "Drawing captions and graphics", seconds: 6, each: 1.3 },
  saving: { label: "Saving your reel", seconds: 5, each: 0.15 },
} as const;
export type Step = keyof typeof STEPS;
/** The steps of a new reel, and of a free re-render after corrections. */
export const FULL: Step[] = ["files", "listening", "languages", "watching", "planning", "cutting", "drawing", "saving"];
export const RERENDER: Step[] = ["files", "drawing", "saving"];
type Job = "full" | "rerender";
/** Used as long as nobody knows how long the video is. */
const USUAL_VIDEO = 30;
/** Usual time of one step, or of a whole job, for a video of so many seconds. */
export const stepSeconds = (step: Step, video?: number | null) => STEPS[step].seconds + STEPS[step].each * (video || USUAL_VIDEO);
export const jobSeconds = (job: Job, video?: number | null) => (job === "full" ? FULL : RERENDER).reduce((n, s) => n + stepSeconds(s, video), 0);
/** Overall progress in percent, so that the bar moves evenly. `part` is how much of this step is done, from 0 to 1. */
export function percent(step: Step, part: number, job: Job, video?: number | null): number {
  const steps = job === "full" ? FULL : RERENDER, before = steps.slice(0, Math.max(0, steps.indexOf(step))).reduce((n, s) => n + stepSeconds(s, video), 0);
  return Math.round((before + stepSeconds(step, video) * Math.min(1, Math.max(0, part))) / jobSeconds(job, video) * 100);
}
/** How much of a step is probably done after so many seconds, when the step cannot say it. It slows down near the end and never says "finished". */
export const guess = (seconds: number, usual: number) => { const k = seconds / usual; return k < 1 ? k * 0.85 : 1 - 0.15 / k; };
/** "about 40 seconds", "about 2 minutes". Never exact, because nobody can promise that. */
export function about(seconds: number): string {
  if (seconds < 8) return "a few seconds";
  if (seconds < 55) return `about ${Math.ceil(seconds / 10) * 10} seconds`;
  const n = Math.max(1, Math.round(seconds / 60));
  return `about ${n} minute${n === 1 ? "" : "s"}`;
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

/** Next to a finished reel ".../full-<code>.mp4" lies ".../watch-<code>.mp4", a light version for watching. Reels made before 2026-12-24 have no light one. */
export const watchKey = (reelKey: string | null): string | null => reelKey && /\/full-[^/]+$/.test(reelKey) ? reelKey.replace(/\/full-([^/]+)$/, "/watch-$1") : null;

/** Notes that start like this must be seen: the page shows them openly, above everything else. */
export const PLEASE_CHECK = "Please check: ";
/** Neither Google nor Claude could look at the video. */
export const NOT_WATCHED = `${PLEASE_CHECK}the AI services were too busy to look at this video, so the reel was made without that. If you said a sentence twice, both are still in it, and a graphic may cover something that you hold up.`;

export type Status = "uploading" | "queued" | "working" | "done" | "failed";
/** One line of the table `reels`. */
export type Reel = {
  id: string; owner_id: string; business_id: string | null; business_name: string; phone: string; address: string; price: string; offer: string;
  template: Template; music_on: boolean;
  raw_key: string | null; logo_key: string | null; photo_keys: string[]; cut_key: string | null; before_key: string | null; reel_key: string | null; thumb_key: string | null;
  files_deleted_at: string | null; status: Status; job: "full" | "rerender"; step: Step | ""; progress: number; attempts: number; claim: string | null;
  submitted_at: string | null; finished_at: string | null; error: string; state: unknown; edit: unknown; texts: string[]; notes: string[]; music_credit: string;
  video_seconds: number | null; work_seconds: number | null; created_at: string;
};

/** One word on the reel page. `text` is the corrected text, `was` what the AI wrote. */
export type CaptionWord = { text: string; was: string; start: number; end: number; doubt: string; afterPause?: boolean; phrase?: number };
