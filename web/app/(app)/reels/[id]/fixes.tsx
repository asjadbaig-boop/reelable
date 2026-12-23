"use client";
import { Play, RotateCcw } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Templates } from "@/components/templates.tsx";
import { button, card, cx, Field, input, Notice, Spinner } from "@/components/ui.tsx";
import { fixReel } from "@/lib/actions.ts";
import type { ReelView } from "@/lib/view.ts";
import { moneyText, priceText } from "../../../../../shared/money.ts";
import { makePages } from "../../../../../shared/pages.ts";
import { emptyFor, LIMITS, type CaptionWord, type Details } from "../../../../../shared/reels.ts";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const FIELDS = [["price", "Price", 40], ["offer", "Offer", 80], ["businessName", "Business name", 80], ["phone", "Phone", 40], ["address", "Address", 120]] as const;

/** What an amount will look like, when that is not what was typed. */
const shown = (field: string, typed: string) => { const text = field === "price" ? priceText(typed) : field === "offer" ? moneyText(typed) : typed.trim(); return text === typed.trim() ? undefined : `Shown as ${text}`; };

export function Fixes({ reel, words, onPlay }: { reel: ReelView; words: CaptionWord[]; onPlay: (from: number, to: number) => void }) {
  const [texts, setTexts] = useState(() => words.map((w) => w.text)), [details, setDetails] = useState<Details>(reel.details), [template, setTemplate] = useState(reel.template), [error, setError] = useState(""), [saving, start] = useTransition();
  // The lines as they were when the page was opened, so nothing jumps while you type. `place`: the phrase, or in older reels the word, that a doubt is about.
  const { all, lines, ends } = useMemo(() => { const all = words.map((w, i) => ({ ...w, i, place: w.phrase ?? -i - 1 })); return { all, lines: makePages(all), ends: new Map(all.map((w) => [w.place, w.i])) }; }, [words]);
  // A place counts as checked as soon as one of its words was changed.
  const checked = new Set(all.filter((w) => texts[w.i].trim() !== w.was).map((w) => w.place)), unsure = (w: (typeof all)[number]) => !!w.doubt && !checked.has(w.place);
  const open = [...new Map(all.filter(unsure).map((w) => [w.place, w.doubt])).values()], doubts = open.length;
  // The same reason for many lines is said once, above them.
  const often = open.find((d) => open.filter((x) => x === d).length > 3);
  const changed = texts.filter((t, i) => t.trim() !== words[i].text).length + FIELDS.filter(([k]) => details[k].trim() !== reel.details[k]).length + Number(template !== reel.template);
  const save = () => start(async () => { const a = await fixReel({ id: reel.id, template, texts, ...details }).catch(() => ({ error: "No answer from the server. Please try again." })); setError(a.error ?? ""); });

  return (
    <form className={cx(card, "grid gap-6 p-5 md:p-6")} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div><h2 className="text-lg">Change your reel</h2><p className="mt-0.5 text-[15px] text-soft">Another style, other words, price or offer. The reel is made again for free, without asking any AI.</p></div>

      <div className="grid gap-3">
        <h3 className="text-base">Style</h3>
        <Templates name="fix-template" value={template} onChange={setTemplate} />
        {template !== reel.template && emptyFor(template, details) && <Notice look="wait">{emptyFor(template, details)}</Notice>}
      </div>

      <h3 className="-mb-3 text-base">Details</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map(([k, label, most]) => (
          <div key={k} className={cx(k === "address" && "sm:col-span-2")}><Field id={`fix-${k}`} label={label} hint={shown(k, details[k])}><input id={`fix-${k}`} value={details[k]} maxLength={most} autoComplete="off" inputMode={k === "phone" ? "tel" : undefined} onChange={(e) => setDetails({ ...details, [k]: e.target.value })} className={input} /></Field></div>))}
      </div>
      <p className="-mt-3 text-sm text-soft">Shown just as you type it, only amounts get the Indian form. An empty field is hidden in the reel.</p>

      <div className="grid gap-3">
        <div><h3 className="text-base">Captions</h3><p className="mt-0.5 text-sm text-soft">In English, also where you spoke another language. Tap a word to change it. An empty word is hidden.</p></div>
        {doubts > 0 && <Notice look="wait">{doubts === 1 ? "One place is" : `${doubts} places are`} marked. Please listen and check {doubts === 1 ? "it" : "them"}.{often && ` ${often}`}</Notice>}
        <ol className="grid divide-y divide-line">
          {lines.map((line) => (
            <li key={line.words[0].i} className="grid grid-cols-[44px_minmax(0,1fr)] items-start gap-2 py-2">
              <button type="button" onClick={() => onPlay(line.start, line.words.at(-1)!.end)} aria-label={`Play this line, at ${clock(line.start)}`} className="grid min-h-11 place-items-center rounded-xl text-accent hover:bg-accent-pale"><span className="grid justify-items-center"><Play aria-hidden className="size-4 fill-current" /><span className="text-xs font-medium tabular-nums text-soft">{clock(line.start)}</span></span></button>
              <div>
                <div className="flex flex-wrap gap-1.5">{line.words.map((w) => <WordField key={w.i} word={w} text={texts[w.i]} no={w.i + 1} unsure={unsure(w)} onChange={(t) => setTexts(texts.map((x, i) => i === w.i ? t : x))} />)}</div>
                {line.words.map((w) => {
                  const other = texts[w.i].trim() !== w.was;
                  return (other || (unsure(w) && w.doubt !== often && ends.get(w.place) === w.i)) && (
                    <p key={w.i} className={cx("mt-1.5 flex flex-wrap items-center gap-x-2 text-sm wrap-anywhere", other ? "text-soft" : "text-wait")}>
                      {other ? <>Before: {w.was}<button type="button" onClick={() => setTexts(texts.map((x, i) => i === w.i ? w.was : x))} className="-my-1.5 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 font-semibold text-accent"><RotateCcw aria-hidden className="size-3.5" />Undo</button></>
                        : w.phrase ? <>Please check. {w.doubt}</> : <>Check "{w.was}": {w.doubt}</>}
                    </p>);
                })}
              </div>
            </li>))}
        </ol>
      </div>

      <div className={cx("-mx-5 -mb-5 grid gap-2 rounded-b-3xl border-t border-line bg-card/95 p-5 backdrop-blur md:-mx-6 md:-mb-6 md:px-6", changed > 0 && "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0")}>
        {error && <Notice look="bad">{error}</Notice>}
        <button type="submit" disabled={saving || !changed} className={cx(button.main, "w-full")}>{saving ? <><Spinner />Saving ...</> : changed ? `Make the reel again (${changed} ${changed === 1 ? "change" : "changes"})` : "No changes yet"}</button>
      </div>
    </form>
  );
}

/** One word, as wide as its text. The phone must not "correct" it. */
function WordField({ word: w, text, no, unsure, onChange }: { word: CaptionWord; text: string; no: number; unsure: boolean; onChange: (text: string) => void }) {
  const look = !text.trim() ? "border-dashed border-field bg-paper" : text !== w.text ? "border-accent bg-accent-pale" : unsure ? "border-wait bg-wait-pale" : "border-line bg-paper";
  return (
    <span className={cx("relative inline-grid min-h-11 min-w-11 max-w-full items-center rounded-xl border focus-within:border-accent focus-within:outline-2 focus-within:outline-accent/30", look)}>
      <span aria-hidden className="invisible col-start-1 row-start-1 truncate whitespace-pre px-3 text-base">{text || "hidden"}</span>
      <input value={text} onChange={(e) => onChange(e.target.value)} aria-label={`Word ${no}`} placeholder="hidden" maxLength={LIMITS.wordLetters} size={1} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} translate="no"
        className="absolute inset-0 w-full rounded-xl bg-transparent px-3 text-base outline-none placeholder:text-soft placeholder:italic" />
    </span>
  );
}
