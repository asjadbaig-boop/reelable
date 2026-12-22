"use client";
import { X } from "lucide-react";
import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { cx } from "@/components/ui.tsx";

/** Plays a few seconds of the finished reel, for the corrections. */
export type PlayerHandle = { play: (from: number, to: number) => void; close: () => void };

export function Player({ ref, video, before, poster, title }: { ref: Ref<PlayerHandle>; video: string; before: string | null; poster: string | null; title: string }) {
  const [old, setOld] = useState(false), [small, setSmall] = useState(false), big = useRef<HTMLVideoElement>(null), mini = useRef<HTMLVideoElement>(null), end = useRef(Infinity);

  useImperativeHandle(ref, () => ({
    play(from, to) {
      const b = big.current?.getBoundingClientRect(), seen = !old && b && b.top > -b.height / 3 && b.bottom < innerHeight + b.height / 3;
      // The big player is out of sight on a phone while you correct words further down. Then a small one comes to you.
      const v = seen ? big.current! : mini.current!, other = seen ? mini.current! : big.current;
      other?.pause(); setSmall(!seen);
      if (!v.src) v.src = video;
      end.current = to + 0.15;
      const jump = () => { v.currentTime = Math.max(0, from - 0.1); };
      if (v.readyState) jump(); else v.addEventListener("loadedmetadata", jump, { once: true });
      // Directly after the tap, or phones do not allow sound.
      void v.play().catch(() => {});
    },
    close() { mini.current?.pause(); setSmall(false); },
  }), [old, video]);
  const stopAtEnd = (v: HTMLVideoElement) => { if (v.currentTime >= end.current) { v.pause(); end.current = Infinity; } };

  return (
    <div className="grid gap-4">
      {before && (
        <div role="radiogroup" aria-label="Which video" className="grid grid-cols-2 rounded-2xl bg-line/70 p-1">
          {([["Before", true], ["After", false]] as const).map(([name, is]) => (
            <label key={name} className={cx("grid min-h-11 cursor-pointer place-items-center rounded-xl text-[15px] font-semibold transition has-focus-visible:outline-2 has-focus-visible:outline-accent", old === is ? "bg-card shadow-card" : "text-soft")}>
              <input type="radio" name="which" checked={old === is} onChange={() => { end.current = Infinity; setOld(is); }} className="sr-only" />{name}
            </label>))}
        </div>)}
      <div className="overflow-hidden rounded-3xl bg-ink">
        <video key={old ? "before" : "after"} ref={big} src={old ? before! : video} poster={old ? undefined : poster ?? undefined} controls playsInline preload="metadata" aria-label={`${title}, ${old ? "before" : "finished reel"}`}
          onTimeUpdate={(e) => stopAtEnd(e.currentTarget)} className="aspect-[9/16] w-full object-contain" />
      </div>
      <div className={cx("fixed right-4 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-20 w-28 overflow-hidden rounded-2xl bg-ink shadow-xl ring-1 ring-white/60 md:bottom-28", !small && "hidden")}>
        <video ref={mini} poster={poster ?? undefined} playsInline preload="none" aria-label="This line in your reel" onTimeUpdate={(e) => stopAtEnd(e.currentTarget)} className="aspect-[9/16] w-full object-contain" />
        <button type="button" onClick={() => { mini.current?.pause(); setSmall(false); }} aria-label="Close the small video" className="absolute right-0 top-0 grid size-11 place-items-center"><span className="grid size-7 place-items-center rounded-full bg-ink/75 text-white"><X aria-hidden className="size-4" /></span></button>
      </div>
    </div>
  );
}
