// What the pages show about a reel. Runs on the server; only what is needed goes to the phone.
import "server-only";
import type { CaptionWord, Details, Reel, Status, Step } from "../../shared/reels.ts";
import { viewLink } from "./files.ts";
import { must } from "./session.ts";
import type { Me } from "./api.ts";

/** What changes while a reel is made. The reel page asks for it every 2 seconds. */
export type Progress = Pick<Reel, "status" | "job" | "step" | "progress" | "error"> & { online: boolean };

export type Tile = { id: string; title: string; about: string; when: string; status: Status; step: Step | ""; progress: number; job: Reel["job"]; retrying: boolean; picture: string | null };
export const titleOf = (r: Pick<Reel, "business_name" | "offer" | "price">) => r.business_name || r.offer || r.price || "Reel";
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }), clock = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
/** "Today, 4:05 pm" or "18 Dec". */
export function whenOf(at: string): string {
  const d = new Date(at), days = [0, 1].findIndex((n) => day.format(d) === day.format(Date.now() - n * 86_400_000) && Date.now() - d.getTime() < 3 * 86_400_000);
  return days < 0 ? day.format(d) : `${["Today", "Yesterday"][days]}, ${clock.format(d)}`;
}

export async function tiles({ db }: Me, most: number): Promise<{ tiles: Tile[]; more: boolean }> {
  const rows = await must("list your reels", db.from("reels").select("id, business_name, price, offer, status, step, progress, job, error, thumb_key, submitted_at, created_at")
    .neq("status", "uploading").order("created_at", { ascending: false }).limit(most + 1)) as Reel[];
  return { more: rows.length > most, tiles: await Promise.all(rows.slice(0, most).map(async (r) => ({
    id: r.id, title: titleOf(r), about: r.business_name ? [r.price, r.offer].filter(Boolean).join(" · ") : "", when: whenOf(r.submitted_at ?? r.created_at), status: r.status, step: r.step, progress: r.progress, job: r.job,
    retrying: r.status === "queued" && !!r.error, picture: await viewLink(r.thumb_key) }))) };
}

/** The newest reels and the editor in one short text. When it is a different one, there is something new to show. */
export async function news({ db }: Me): Promise<{ news: string; online: boolean; working: boolean }> {
  const [rows, online] = await Promise.all([
    must("look for news", db.from("reels").select("id, status, progress").neq("status", "uploading").order("created_at", { ascending: false }).limit(12)), must("ask for the editor", db.rpc("editor_online"))]);
  return { news: [online ? "on" : "off", ...rows.map((r) => `${r.id.slice(0, 8)} ${r.status} ${r.progress}`)].join(","), online, working: rows.some((r) => r.status === "queued" || r.status === "working") };
}

export type ReelView = {
  id: string; title: string; when: string; progress: Progress; details: Details;
  /** Changes with each new version of the finished reel. */
  version: string;
  video: string | null; before: string | null; poster: string | null; download: string | null; fileName: string;
  /** Null when corrections are not possible (yet, or any more). `why` says so in that case. */
  words: CaptionWord[] | null; why: string; canRetry: boolean;
  notes: string[]; credit: string; sample: boolean; seconds: number | null; made: number | null;
  /** Every question to an AI service, in the order it was asked. A service that had no room is listed too, with its reason. */
  costs: { what: string; who: string; seconds: number | null; inr: number; note: string }[];
};

export async function reelView({ db }: Me, id: string): Promise<ReelView | null> {
  const [{ data }, costs, online] = await Promise.all([
    db.from("reels").select("*").eq("id", id).neq("status", "uploading").maybeSingle(),
    must("list the costs", db.from("cost_logs").select("service, what, cost_inr, seconds, note").eq("reel_id", id).order("id")),
    must("ask for the editor", db.rpc("editor_online"))]);
  const r = data as Reel | null;
  if (!r) return null;
  const state = r.state as { words: CaptionWord[]; mock: boolean } | null;
  const name = `${titleOf(r).normalize("NFKD").replace(/[^\w]+/g, "-").replace(/^-+|-+$/g, "") || "reel"}-${(r.submitted_at ?? r.created_at).slice(0, 10)}.mp4`;
  return {
    id: r.id, title: titleOf(r), when: whenOf(r.submitted_at ?? r.created_at),
    progress: { status: r.status, job: r.job, step: r.step, progress: r.progress, error: r.error, online },
    version: r.reel_key ?? "", details: { businessName: r.business_name, phone: r.phone, price: r.price, offer: r.offer },
    video: await viewLink(r.reel_key), before: await viewLink(r.before_key), poster: await viewLink(r.thumb_key), download: await viewLink(r.reel_key, name), fileName: name,
    words: state && !r.files_deleted_at ? state.words.map((w, i) => ({ text: r.texts[i] ?? w.text, was: w.text, start: w.start, end: w.end, doubt: w.doubt, afterPause: w.afterPause, phrase: w.phrase })) : null,
    why: r.files_deleted_at ? "The working files of this reel were deleted to save space, so it cannot be corrected any more. The finished reel stays." : "",
    canRetry: r.status === "failed" && (r.job === "full" ? !!r.raw_key : !r.files_deleted_at),
    notes: r.notes, credit: r.music_credit, sample: state?.mock ?? false, seconds: r.video_seconds, made: r.work_seconds,
    // Without the number of tokens, which only the window of the worker shows.
    costs: (costs as { service: string; what: string; cost_inr: number; seconds: number | null; note: string }[]).map((c) => ({ what: big(c.what.replace(/ \([\d,]+ in, [\d,]+ out\)$/, "")), who: whoIs(c.service), seconds: c.seconds, inr: Number(c.cost_inr), note: c.note })),
  };
}
const big = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "claude-sonnet-5-6" is shown as "Claude Sonnet 5.6". */
const whoIs = (service: string) => service.replace(/-(\d+)-(\d+)$/, " $1.$2").split(/[-:\s]+/).map(big).join(" ");
