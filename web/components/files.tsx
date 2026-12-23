"use client";
import { Check, RotateCcw, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { uploads, type Upload } from "@/lib/draft.ts";
import { about } from "../../shared/reels.ts";
import { Bar, cx } from "./ui.tsx";

/** A place to tap or to drop files on. It is a real file field, so the phone offers camera, photos and files. */
export function Picker({ id, accept, multiple, onFiles, invalid, className, children }: { id: string; accept: string; multiple?: boolean; onFiles: (files: File[]) => void; invalid?: boolean; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  return (
    <label htmlFor={id} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files].slice(0, multiple ? undefined : 1)); }}
      className={cx("flex cursor-pointer items-center justify-center gap-3 rounded-2xl border border-dashed p-4 text-center transition hover:border-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent", invalid ? "border-bad" : "border-field", over && "border-accent bg-accent-pale", className)}>
      {/* Emptied after each choice, so the same file can be chosen again. */}
      <input id={id} type="file" accept={accept} multiple={multiple} aria-invalid={invalid} className="sr-only" onChange={(e) => { const files = [...e.target.files ?? []]; e.target.value = ""; if (files.length) onFiles(files); }} />
      {children}
    </label>
  );
}

const megabytes = (n: number) => n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
const REMOVE = "grid size-11 shrink-0 place-items-center rounded-full";

/** One chosen file: what it is, how far the upload is, and a way out. `left`: seconds until everything has arrived. */
export function FileCard({ upload: u, icon, picture, tile, left = null }: { upload: Upload; icon: ReactNode; picture?: boolean; tile?: boolean; left?: number | null }) {
  const [blind, setBlind] = useState(false), part = Math.floor(u.sent / u.size * 100);
  // Not every browser can show a HEIC photo or an iPhone video. Then there is an icon.
  const preview = blind ? <span className="grid size-full place-items-center text-soft">{icon}</span>
    : picture ? <img src={u.preview} alt={u.name} onError={() => setBlind(true)} className={cx("size-full", u.kind === "photo" ? "object-cover" : "object-contain p-1")} />
      : <video src={`${u.preview}#t=0.5`} muted playsInline preload="metadata" aria-label={u.name} onError={() => setBlind(true)} className="size-full object-cover" />;
  const again = <button type="button" onClick={() => uploads.again(u.id)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent"><RotateCcw aria-hidden className="size-4" />Retry</button>;
  if (tile) return (
    <div className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-paper">
      {preview}
      <button type="button" onClick={() => uploads.drop(u.id)} aria-label={`Remove ${u.name}`} className={cx(REMOVE, "absolute right-0 top-0")}><span className="grid size-7 place-items-center rounded-full bg-ink/75 text-white"><X aria-hidden className="size-4" /></span></button>
      {u.state === "sending" && <div className="absolute inset-x-2 bottom-2"><Bar value={part} label={`Upload of ${u.name}`} /></div>}
      {u.state === "stuck" && <div className="absolute inset-x-0 bottom-0 grid place-items-center bg-card/95" title={u.error}>{again}</div>}
    </div>
  );
  return (
    <div className="grid gap-2 rounded-2xl border border-line p-3">
      <div className="flex items-center gap-3">
        <div className={cx("shrink-0 overflow-hidden rounded-xl bg-paper", picture ? "size-14" : "h-20 w-14")}>{preview}</div>
        <div className="grid min-w-0 grow gap-1.5">
          <p className="truncate text-[15px] font-medium">{u.name}</p>
          {u.state === "done" ? <p className="flex items-center gap-1.5 text-sm font-medium text-good"><Check aria-hidden className="size-4" />Uploaded, {megabytes(u.size)}</p>
            : <><Bar value={part} label={`Upload of ${u.name}`} /><p className="text-sm text-soft tabular-nums">{megabytes(u.sent)} of {megabytes(u.size)}{u.state === "sending" && left !== null && `, ${about(left)} left`}</p></>}
        </div>
        <button type="button" onClick={() => uploads.drop(u.id)} aria-label={`Remove ${u.name}`} className={cx(REMOVE, "text-soft hover:bg-paper hover:text-ink")}><X aria-hidden className="size-5" /></button>
      </div>
      {u.state === "stuck" && <div role="alert" className="flex flex-wrap items-center justify-between gap-x-4 pl-1 text-sm text-bad"><span>{u.error}</span>{again}</div>}
    </div>
  );
}
