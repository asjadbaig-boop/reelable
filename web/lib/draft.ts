// The reel that is being put together, with its uploads. It lives outside the pages, so uploads go on while you look around in the app.
"use client";
import { useSyncExternalStore } from "react";
import { endingOf, LIMITS, type Details, type Template } from "../../shared/reels.ts";
import { PART_BYTES } from "../../shared/storage.ts";
import { Refused, sendParts } from "./send.ts";

export type Kind = "raw" | "photo" | "logo" | "business";
/** `seconds`: length of a video, when this browser can tell. */
export type Upload = { id: string; kind: Kind; name: string; size: number; preview: string; seconds: number | null; state: "sending" | "stuck" | "done"; sent: number; key: string; error: string };
export type Fields = Details & { businessId: string | null; keepBusiness: boolean; music: boolean; template: Template };
export type Draft = {
  fields: Fields; uploads: Upload[];
  /** The user has pressed "Make my reel". It is sent by itself when the last upload is done. */
  pressed: boolean; sending: boolean; error: string;
  /** Trying the same again can help, because only the connection or the server had a problem. */
  again: boolean;
  /** The number of the reel after it was sent. */
  sent: string | null;
};
const EMPTY: Draft = { fields: { businessId: null, keepBusiness: true, businessName: "", phone: "", address: "", price: "", offer: "", music: true, template: "new_arrival" }, uploads: [], pressed: false, sending: false, error: "", again: false, sent: null };

export async function api<T>(path: string, method: string, body: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(path, { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }); } catch { throw new Error("No internet connection. Please try again."); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw r.status < 500 ? new Refused(data.error ?? "This did not work. Please try again.") : new Error(data.error ?? "The app does not answer right now. Please try again.");
  return data as T;
}

/** One request that sends bytes. `fetch` cannot say how far an upload is, this older way can. */
const put = (link: string, body: Blob, type: string, moved: (bytes: number) => void, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const x = new XMLHttpRequest(), stop = () => x.abort();
  let last = Date.now();
  // A connection can be dead without any error.
  const watch = setInterval(() => { if (Date.now() - last > 45_000) stop(); }, 5000);
  signal.addEventListener("abort", stop);
  x.open("PUT", link);
  if (type) x.setRequestHeader("Content-Type", type);
  x.upload.onprogress = (e) => { last = Date.now(); moved(e.loaded); };
  x.onload = () => x.status < 300 ? resolve() : reject(new Error(`The file store answered ${x.status}.`));
  x.onerror = x.onabort = () => reject(new Error("The connection was lost."));
  x.onloadend = () => { clearInterval(watch); signal.removeEventListener("abort", stop); };
  x.send(body);
});

/** Phones cut connections in the background and without a network. Then there is no point in trying. */
const awake = () => new Promise<void>((done) => {
  const events = [[window, "online"], [document, "visibilitychange"], [window, "focus"]] as const;
  const look = () => { if (!navigator.onLine || document.visibilityState !== "visible") return; for (const [on, name] of events) on.removeEventListener(name, look); done(); };
  for (const [on, name] of events) on.addEventListener(name, look);
  look();
});

/** A question to our own server in the middle of an upload. A short break in the connection is no reason to stop. */
async function insist<T>(question: () => Promise<T>, signal: AbortSignal): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    await awake(); signal.throwIfAborted();
    try { return await question(); } catch (e) { if (e instanceof Refused || attempt === 4) throw e; }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
}

/** Sends one file from start to end and goes on with whatever is missing. Returns its name in the bucket. */
export async function sendFile(file: File, o: { kind: Kind; reelId: string | null; ticket: { key: string; uploadId: string | null; type: string; links: Record<string, string> } | null; onTicket: (t: NonNullable<typeof o.ticket>) => void; moved: (bytes: number) => void; signal: AbortSignal }): Promise<string> {
  const { signal } = o;
  let t = o.ticket;
  if (!t) { t = await insist(() => api("/api/uploads", "POST", { kind: o.kind, reelId: o.reelId, name: file.name, type: file.type, size: file.size }), signal); o.onTicket(t!); }
  const ticket = t!, whole = !ticket.uploadId, size = (n: number) => whole ? file.size : Math.min(PART_BYTES, file.size - (n - 1) * PART_BYTES);
  const check = () => api<{ missing: number[]; links: Record<string, string> }>("/api/uploads/finish", "POST", { key: ticket.key, uploadId: ticket.uploadId, size: file.size });
  // When going on with an older upload, ask first what has already arrived.
  let links = ticket.links, left = o.ticket ? null : Object.keys(links).map(Number), trouble: unknown = null;
  for (let before = Infinity; ;) {
    if (!left) { const c = await insist(check, signal); left = c.missing; links = c.links; }
    if (!left.length) { o.moved(file.size); return ticket.key; }
    // Twice the same parts missing: something is wrong that trying again does not solve.
    if (left.length >= before) throw trouble ?? new Error("The upload does not arrive completely.");
    before = left.length;
    const there = file.size - left.reduce((n, p) => n + size(p), 0);
    try {
      await sendParts(left, (n, moved) => put(links[n], whole ? file : file.slice((n - 1) * PART_BYTES, n * PART_BYTES), whole ? ticket.type : "", moved, signal), { ready: awake, signal, moved: (b) => o.moved(there + b) });
    } catch (e) { signal.throwIfAborted(); trouble = e; }
    left = null;
  }
}

/** Length of a video, or null when this browser cannot tell. Then the editor checks it. */
const lengthOf = (url: string) => new Promise<number | null>((done) => {
  const v = document.createElement("video"), end = (n: number | null) => { clearTimeout(late); v.removeAttribute("src"); done(n); }, late = setTimeout(() => end(null), 6000);
  v.preload = "metadata"; v.muted = true; v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : null); v.onerror = () => end(null); v.src = url;
});
/** What is wrong with a file, before anything is sent, and how long a video is. */
export async function check(kind: Kind, file: File, preview: string): Promise<{ wrong: string; seconds: number | null }> {
  const seconds = kind === "raw" && file.size ? await lengthOf(preview) : null;
  return { wrong: complaint(kind, file, seconds), seconds };
}
function complaint(kind: Kind, file: File, seconds: number | null): string {
  const most = kind === "raw" ? LIMITS.videoBytes : LIMITS.pictureBytes;
  if (!endingOf(kind === "raw" ? "video" : kind === "photo" ? "picture" : "logo", file.name, file.type)) return kind === "raw" ? "Please choose a video (MP4 or MOV)." : kind === "photo" ? "Please choose a picture (JPG, PNG, WebP or HEIC)." : "Please choose a logo as PNG, JPG or WebP.";
  if (!file.size) return "This file is empty.";
  if (file.size > most) return `This file has ${Math.round(file.size / 1024 / 1024)} MB. The limit is ${most / 1024 / 1024} MB.`;
  return seconds && seconds > LIMITS.videoSeconds + 1 ? `This video is ${(seconds / 60).toFixed(1)} minutes long. The limit is ${LIMITS.videoSeconds / 60} minutes. Please make it shorter first.` : "";
}

let draft = EMPTY, reel: Promise<string> | null = null, lock: WakeLockSentinel | null = null;
const listeners = new Set<() => void>(), stops = new Map<string, AbortController>(), files = new Map<string, { file: File; ticket: Parameters<typeof sendFile>[1]["ticket"] }>();
const busy = () => draft.uploads.some((u) => u.state === "sending");
/** How much had been sent at some moments of the last 15 seconds. It says how fast the connection is right now. */
let pace: { at: number; sent: number }[] = [];
const sentOf = (all: Upload[]) => all.reduce((n, u) => n + u.sent, 0), sizeOf = (all: Upload[]) => all.reduce((n, u) => n + u.size, 0);
/** What a person can do about it. The technical reason helps nobody on a phone. */
const inWords = (e: unknown) => e instanceof Refused ? e.message : navigator.onLine ? "The connection broke off. Press Retry, it goes on where it stopped." : "No internet connection. Press Retry when you are online again.";

function change(values: Partial<Draft>) {
  const was = busy();
  draft = { ...draft, ...values };
  if (busy() !== was) guard(busy());
  for (const l of listeners) l();
}
const changeUpload = (id: string, values: Partial<Upload>) => change({ uploads: draft.uploads.map((u) => u.id === id ? { ...u, ...values } : u) });

/** While files travel: ask before the page is closed, and keep the screen on. */
const ask = (e: BeforeUnloadEvent) => e.preventDefault();
const keepOn = () => { if (busy() && document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (busy()) lock = l; else void l.release(); }, () => {}); };
function guard(on: boolean) {
  window[on ? "addEventListener" : "removeEventListener"]("beforeunload", ask as EventListener);
  document[on ? "addEventListener" : "removeEventListener"]("visibilitychange", keepOn);
  if (on) keepOn(); else { void lock?.release().catch(() => {}); lock = null; }
}

async function run(id: string) {
  const entry = files.get(id), u = draft.uploads.find((x) => x.id === id);
  if (!entry || !u) return;
  const stop = new AbortController(); stops.set(id, stop);
  changeUpload(id, { state: "sending", error: "" });
  let shown = 0;
  try {
    const reelId = await (reel ??= insist(() => api<{ id: string }>("/api/reels", "POST", {}), new AbortController().signal).then((r) => r.id).catch((e) => { reel = null; throw e; }));
    const key = await sendFile(entry.file, { kind: u.kind, reelId, ticket: entry.ticket, onTicket: (t) => { entry.ticket = t; }, signal: stop.signal,
      // Not more often than the eye can follow.
      moved: (sent) => {
        const now = Date.now();
        if (now - shown <= 150 && sent !== u.size) return;
        shown = now; changeUpload(id, { sent });
        const all = sentOf(draft.uploads);
        // Less than before: a part has to be sent again, or a file was taken out.
        pace = all < (pace.at(-1)?.sent ?? 0) ? [] : pace.filter((p) => now - p.at < 15_000);
        pace.push({ at: now, sent: all });
      } });
    changeUpload(id, { state: "done", key, sent: u.size });
    await send();
  } catch (e) { if (!stop.signal.aborted) changeUpload(id, { state: "stuck", error: inWords(e) }); }
}

/** Sends the reel when the button was pressed and every file has arrived. */
async function send() {
  const { fields: { businessId, ...f }, uploads: all, pressed, sending } = draft, raw = all.find((u) => u.kind === "raw");
  if (!pressed || sending || !raw || all.some((u) => u.state !== "done")) return;
  change({ sending: true, error: "" });
  try {
    const id = await reel!;
    const saved = await api<{ businessId: string | null }>(`/api/reels/${id}`, "PUT", { ...f, businessId, rawKey: raw.key, logoKey: businessId ? null : all.find((u) => u.kind === "logo")?.key ?? null, photoKeys: all.filter((u) => u.kind === "photo").map((u) => u.key) });
    // The next reel is most likely for the same business.
    clear(); change({ ...EMPTY, fields: { ...EMPTY.fields, businessId: saved.businessId, businessName: f.businessName, phone: f.phone, address: f.address }, sent: id });
  } catch (e) { change({ sending: false, pressed: false, again: !(e instanceof Refused), error: e instanceof Error ? e.message : String(e) }); }
}
function clear() {
  for (const s of stops.values()) s.abort();
  for (const u of draft.uploads) URL.revokeObjectURL(u.preview);
  stops.clear(); files.clear(); reel = null; pace = [];
}

export const uploads = {
  /** Checks the file and starts sending it at once. Returns what is wrong with it, or nothing. */
  async add(kind: Kind, file: File): Promise<string> {
    const preview = URL.createObjectURL(file), { wrong, seconds } = await check(kind, file, preview);
    if (wrong) { URL.revokeObjectURL(preview); return wrong; }
    // One video and one logo; a new one takes the place of the old one.
    if (kind !== "photo") for (const old of draft.uploads.filter((u) => u.kind === kind)) uploads.drop(old.id);
    const id = crypto.randomUUID?.() ?? String(Math.random());
    files.set(id, { file, ticket: null });
    pace = [];
    change({ uploads: [...draft.uploads, { id, kind, name: file.name, size: file.size, preview, seconds, state: "sending", sent: 0, key: "", error: "" }], error: "" });
    void run(id);
    return "";
  },
  drop(id: string) {
    const ticket = files.get(id)?.ticket, u = draft.uploads.find((x) => x.id === id);
    stops.get(id)?.abort(); stops.delete(id); files.delete(id);
    if (u) URL.revokeObjectURL(u.preview);
    if (ticket) void api("/api/uploads", "DELETE", { key: ticket.key, uploadId: u?.state === "done" ? null : ticket.uploadId }).catch(() => {});
    change({ uploads: draft.uploads.filter((x) => x.id !== id), ...(u?.kind === "raw" && { pressed: false }) });
    void send();
  },
  again: (id: string) => void run(id),
  /** Whoever changes something after "Make my reel" has to look at it once more, so what is sent is always what was confirmed. */
  fill: (values: Partial<Fields>) => change({ fields: { ...draft.fields, ...values }, error: "", pressed: draft.sending }),
  press() { change({ pressed: true, error: "" }); for (const u of draft.uploads) if (u.state === "stuck") void run(u.id); void send(); },
  /** The page has moved on to the reel that was sent. */
  seen: () => change({ sent: null }),
  /** After a logout nothing of the last user may stay. */
  forget() { if (draft !== EMPTY) { clear(); change(EMPTY); } },
};
const watch = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useDraft = () => useSyncExternalStore(watch, () => draft, () => EMPTY);
/** All files together, from 0 to 1. */
export const partOf = (all: Upload[]) => { const size = sizeOf(all); return size ? sentOf(all) / size : 0; };
/** Seconds until all files have arrived, from the speed of the last seconds. Null as long as it is not known. */
export function secondsLeft(all: Upload[]): number | null {
  const a = pace[0], b = pace.at(-1);
  return a && b && b.at - a.at > 1500 && b.sent > a.sent ? (sizeOf(all) - sentOf(all)) / (b.sent - a.sent) * (b.at - a.at) / 1000 : null;
}
