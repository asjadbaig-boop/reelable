"use client";
// Choosing the look of a reel, for a new one and for one that is finished.
import { Check } from "lucide-react";
import { cx } from "@/components/ui.tsx";
import { TEMPLATES, type Template } from "../../shared/reels.ts";

/** The pictures in /public/templates are drawn by the real templates, from a sample (npm run previews). */
export function Templates({ value, onChange, name }: { value: Template; onChange: (t: Template) => void; name: string }) {
  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label="Style" className="grid max-w-lg grid-cols-3 gap-2 sm:gap-3">
        {TEMPLATES.map((t) => {
          const on = t.id === value;
          return (
            <label key={t.id} className={cx("grid cursor-pointer content-start gap-2 rounded-2xl border p-1.5 text-center transition has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent sm:p-2", on ? "border-accent bg-accent-pale" : "border-line hover:border-field")}>
              <input type="radio" name={name} value={t.id} checked={on} onChange={() => onChange(t.id)} aria-describedby={on ? `${name}-about` : undefined} className="sr-only" />
              <span className="relative block aspect-[9/16] overflow-hidden rounded-xl bg-line">
                <img src={`/templates/${t.id}.webp`} alt="" width={360} height={640} className="size-full object-cover" />
                {on && <span className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-accent text-white ring-2 ring-white"><Check aria-hidden className="size-4" strokeWidth={3} /></span>}
              </span>
              <span className={cx("pb-1 text-sm font-semibold leading-tight sm:text-[15px]", on && "text-accent-deep")}>{t.name}</span>
            </label>);
        })}
      </div>
      <p id={`${name}-about`} aria-live="polite" className="text-[15px] text-soft">{TEMPLATES.find((t) => t.id === value)!.about}. The preview is a sample.</p>
    </div>
  );
}
