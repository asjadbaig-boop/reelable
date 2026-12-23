"use client";
import { Check, Film, ImagePlus, Music, Plus, RotateCcw, Store, Video } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { FileCard, Picker } from "@/components/files.tsx";
import { Bar, button, card, cx, Field, input, Notice, Offline, Spinner } from "@/components/ui.tsx";
import { partOf, secondsLeft, uploads, useDraft } from "@/lib/draft.ts";
import { moneyText, priceText } from "../../../../shared/money.ts";
import { about, jobSeconds, LIMITS, TEMPLATES } from "../../../../shared/reels.ts";
import { Confirm } from "./confirm.tsx";

export type SavedBusiness = { id: string; name: string; phone: string; logo: string | null };

function Part({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className={cx(card, "grid grid-cols-1 gap-5 p-5 md:p-6")}><div><h2 className="text-lg">{title}</h2>{hint && <p className="mt-0.5 text-[15px] text-soft">{hint}</p>}</div>{children}</section>;
}
const CHOICE = "flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border px-4 py-2.5 text-[15px] transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";
const look = (on: boolean) => on ? "border-accent bg-accent-pale font-semibold text-accent-deep" : "border-line hover:border-field";

/** The owner sees at once what a typed amount will look like. */
const shownAs = (typed: string, shown: string) => shown && shown !== typed.trim() ? <>Shown as <strong className="font-semibold text-ink">{shown}</strong></> : undefined;

export function NewReel({ businesses, full, online }: { businesses: SavedBusiness[]; full: boolean; online: boolean }) {
  const d = useDraft(), f = d.fields, [wrong, setWrong] = useState<{ raw?: string; photo?: string; logo?: string }>({}), video = useRef<HTMLDivElement>(null);
  const raw = d.uploads.find((u) => u.kind === "raw"), logo = d.uploads.find((u) => u.kind === "logo"), photos = d.uploads.filter((u) => u.kind === "photo");
  const chosen = businesses.find((b) => b.id === f.businessId), part = Math.floor(partOf(d.uploads) * 100), stuck = d.uploads.some((u) => u.state === "stuck"), waiting = d.pressed && !d.sending;
  const [asking, setAsking] = useState(false), left = secondsLeft(d.uploads), time = about(jobSeconds("full", raw?.seconds)), price = priceText(f.price), offer = moneyText(f.offer);

  const choose = (b: SavedBusiness | null) => uploads.fill(b ? { businessId: b.id, businessName: b.name, phone: b.phone } : { businessId: null, businessName: "", phone: "" });
  // The first saved business is chosen, as long as nothing was typed. One that was deleted meanwhile is let go.
  useEffect(() => {
    if (f.businessId ? !chosen : businesses.length && !f.businessName && !f.phone && !d.uploads.length) choose(businesses[0] ?? null);
  }, []);

  const add = async (kind: "raw" | "photo" | "logo", files: File[]) => {
    setWrong({ ...wrong, [kind]: "" });
    const room = kind === "photo" ? LIMITS.photos - photos.length : 1, problems: string[] = [];
    for (const file of files.slice(0, room)) { const w = await uploads.add(kind, file); if (w) problems.push(files.length > 1 ? `${file.name}: ${w}` : w); }
    if (files.length > room) problems.push(`Only ${LIMITS.photos} photos fit into one reel.`);
    if (problems.length) setWrong((x) => ({ ...x, [kind]: problems.join(" ") }));
  };
  // A message above the button pushes it down, behind the bar on a phone.
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => { if (d.error || d.pressed) foot.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [d.error, d.pressed]);
  const press = () => {
    if (!raw) { setWrong({ ...wrong, raw: "Please choose your video first." }); video.current?.scrollIntoView({ behavior: "smooth", block: "center" }); video.current?.querySelector("input")?.focus({ preventScroll: true }); return; }
    setAsking(true);
  };

  return (
    <form className="mt-6 grid grid-cols-1 gap-4" onSubmit={(e) => { e.preventDefault(); press(); }}>
      <Part title="Your video" hint="One person who speaks clearly. 20 to 60 seconds is best, 3 minutes at most. The captions are in English.">
        <div ref={video} className="grid gap-3">
          {raw ? <FileCard upload={raw} left={left} icon={<Film aria-hidden className="size-6" />} /> : (
            <Picker id="raw" accept="video/*,.mp4,.mov,.m4v" onFiles={(x) => add("raw", x)} invalid={!!wrong.raw} className="min-h-44 flex-col">
              <span className="grid size-12 place-items-center rounded-2xl bg-accent-pale text-accent"><Video aria-hidden className="size-6" /></span>
              <span><span className="block font-semibold">Choose a video</span><span className="block text-sm font-normal text-soft">MP4 or MOV, up to {LIMITS.videoBytes / 1024 / 1024} MB. iPhone videos are fine.</span></span>
            </Picker>)}
          {wrong.raw && <p role="alert" className="text-sm font-medium text-bad">{wrong.raw}</p>}
        </div>
      </Part>

      <Part title="Business" hint={businesses.length ? "Shown at the start and at the end of the reel." : "Shown in the reel. It is saved, so you type it only once."}>
        {businesses.length > 0 && (
          <div role="radiogroup" aria-label="Business" className="flex flex-wrap gap-2">
            {[...businesses, null].map((b) => (
              <label key={b?.id ?? "new"} className={cx(CHOICE, "max-w-full", look(f.businessId === (b?.id ?? null)))}>
                <input type="radio" name="business" checked={f.businessId === (b?.id ?? null)} onChange={() => choose(b)} className="sr-only" />
                {b ? b.logo ? <img src={b.logo} alt="" className="size-7 shrink-0 rounded-lg bg-white object-contain" /> : <Store aria-hidden className="size-5 shrink-0" /> : <Plus aria-hidden className="size-5 shrink-0" />}
                <span className="min-w-0 truncate">{b?.name ?? "New business"}</span>
              </label>))}
          </div>)}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="businessName" label="Business name" optional><input id="businessName" value={f.businessName} maxLength={80} autoComplete="organization" onChange={(e) => uploads.fill({ businessName: e.target.value })} className={input} /></Field>
          <Field id="phone" label="Phone" optional><input id="phone" type="tel" inputMode="tel" value={f.phone} maxLength={40} autoComplete="tel" onChange={(e) => uploads.fill({ phone: e.target.value })} className={input} /></Field>
        </div>
        {!f.businessId && (
          <div className="grid gap-3">
            <p className="text-[15px] font-medium">Logo <span className="font-normal text-soft">(optional)</span></p>
            {logo ? <FileCard upload={logo} icon={<ImagePlus aria-hidden className="size-6" />} picture /> :
              <Picker id="logo" accept="image/png,image/jpeg,image/webp" onFiles={(x) => add("logo", x)} invalid={!!wrong.logo} className="min-h-14"><ImagePlus aria-hidden className="size-5 text-accent" /><span className="font-medium">Choose a logo</span></Picker>}
            {wrong.logo && <p role="alert" className="text-sm font-medium text-bad">{wrong.logo}</p>}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]"><input type="checkbox" checked={f.keepBusiness} onChange={(e) => uploads.fill({ keepBusiness: e.target.checked })} className="size-5 accent-accent" />Save this business for next time</label>
          </div>)}
      </Part>

      <Part title="Product" hint="Only what you type here is shown, nothing is invented. Leave a field empty to hide it.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="price" label="Price" optional hint={shownAs(f.price, price)}><input id="price" value={f.price} maxLength={40} placeholder="₹" autoComplete="off" onChange={(e) => uploads.fill({ price: e.target.value })} className={input} /></Field>
          <Field id="offer" label="Offer" optional hint={shownAs(f.offer, offer)}><input id="offer" value={f.offer} maxLength={80} autoComplete="off" onChange={(e) => uploads.fill({ offer: e.target.value })} className={input} /></Field>
        </div>
        <div className="grid gap-3">
          <p className="text-[15px] font-medium">Product photos <span className="font-normal text-soft">(optional, up to {LIMITS.photos})</span></p>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            {photos.map((u) => <FileCard key={u.id} upload={u} icon={<ImagePlus aria-hidden className="size-6" />} picture tile />)}
            {photos.length < LIMITS.photos && <Picker id="photo" multiple accept="image/*,.heic,.heif" onFiles={(x) => add("photo", x)} invalid={!!wrong.photo} className="aspect-square flex-col text-sm"><ImagePlus aria-hidden className="size-6 text-accent" /><span className="font-medium">Add photos</span></Picker>}
          </div>
          {wrong.photo && <p role="alert" className="text-sm font-medium text-bad">{wrong.photo}</p>}
        </div>
      </Part>

      <Part title="Style">
        <div role="radiogroup" aria-label="Template" className="grid gap-2 sm:grid-cols-3">
          {TEMPLATES.map((t) => (
            <label key={t.id} className={cx(CHOICE, "sm:flex-col sm:items-start sm:gap-1 sm:py-4", t.ready ? look(true) : "cursor-not-allowed! border-line text-soft")}>
              <input type="radio" name="template" checked={t.ready} disabled={!t.ready} readOnly className="sr-only" />
              <span className="grow"><span className="block font-semibold">{t.name}</span><span className="block text-sm font-normal text-soft">{t.about}</span></span>
              {t.ready ? <Check aria-hidden className="size-5 shrink-0 sm:hidden" /> : <span className="shrink-0 rounded-full bg-paper px-2.5 py-1 text-xs font-medium">Coming soon</span>}
            </label>))}
        </div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px]">
          <Music aria-hidden className="size-5 text-soft" /><span className="grow font-medium">Quiet background music</span>
          <input type="checkbox" role="switch" checked={f.music} onChange={(e) => uploads.fill({ music: e.target.checked })} className="peer sr-only" />
          <span aria-hidden className="relative h-7 w-12 rounded-full bg-field transition peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent after:absolute after:left-1 after:top-1 after:size-5 after:rounded-full after:bg-white after:transition peer-checked:after:translate-x-5" />
        </label>
      </Part>

      <div ref={foot} className="grid scroll-mb-24 gap-3 py-2">
        {d.error && <Notice look="bad">{d.error}{d.again && <Retry />}</Notice>}
        {waiting && stuck && <Notice look="bad">A file did not arrive completely, because the connection broke off.<Retry /></Notice>}
        {waiting && !stuck && (
          <div className={cx(card, "grid gap-3 p-4")}>
            <p className="flex justify-between gap-4 font-semibold"><span>Uploading{left !== null && <span className="font-normal text-soft">, {about(left)} left</span>}</span><span className="tabular-nums text-accent">{part}%</span></p>
            <Bar value={part} label="Upload" />
            <p className="text-[15px] text-soft">Please keep this page open. When everything has arrived, your reel is sent by itself and takes {time}.</p>
          </div>)}
        {full && <p className="text-center text-[15px] text-soft">Today's limit is reached, so no new reel can be sent before midnight.</p>}
        <button type="submit" disabled={full || d.sending || (waiting && !stuck)} className={cx(button.main, "min-h-14 w-full text-base")}>{d.sending || (waiting && !stuck) ? <><Spinner />{d.sending ? "Sending ..." : `Uploading ${part}%`}</> : "Make my reel"}</button>
      </div>
      <Confirm open={asking} onClose={() => setAsking(false)} onSend={() => { setAsking(false); uploads.press(); }}
        rows={[["Shop name", f.businessName.trim()], ["Price", price], ["Offer", offer], ["Phone", f.phone.trim()], ["Template", TEMPLATES.find((t) => t.id === f.template)!.name]]}>
        {!online && <Offline />}
        {online && <p className="text-[15px] text-soft">{part < 100 ? <>Your files are still uploading ({part}%{left !== null && `, ${about(left)} left`}). Please keep this page open until then. After that your reel takes {time}.</> : `Your reel is ready in ${time}. You can close the app while you wait.`}</p>}
      </Confirm>
    </form>
  );
}

const Retry = () => <button type="button" onClick={() => uploads.press()} className="mt-1 flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-4"><RotateCcw aria-hidden className="size-4" />Retry</button>;
