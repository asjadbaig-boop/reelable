"use client";
import { Check, Copy, Film, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { button, card, cx, Notice, Spinner } from "@/components/ui.tsx";
import { retryReel } from "@/lib/actions.ts";
import type { Progress, ReelView } from "@/lib/view.ts";
import { costText } from "../../../../../shared/money.ts";
import { PLEASE_CHECK, templateName } from "../../../../../shared/reels.ts";
import { Fixes } from "./fixes.tsx";
import { Player, type PlayerHandle } from "./player.tsx";
import { Share } from "./share.tsx";
import { Steps } from "./steps.tsx";

const busy = (p: Progress) => p.status === "queued" || p.status === "working";

export function ReelPage({ reel: r }: { reel: ReelView }) {
  const router = useRouter(), player = useRef<PlayerHandle>(null), [live, setLive] = useState(r.progress), [lost, setLost] = useState(false);
  // Fresh data from the server always wins over what this page has asked for itself.
  const [from, setFrom] = useState(r.progress);
  if (from !== r.progress) { setFrom(r.progress); setLive(r.progress); }

  const working = busy(live);
  useEffect(() => {
    if (!working) return;
    let over = false, timer: ReturnType<typeof setTimeout>, missed = 0;
    const look = async () => {
      if (document.visibilityState === "visible") {
        const now: Progress | null = await fetch(`/api/reels/${r.id}`, { cache: "no-store" }).then((a) => a.ok ? a.json() : null, () => null);
        if (over) return;
        missed = now ? 0 : missed + 1; setLost(missed > 3);
        if (now) { setLive(now); if (!busy(now)) { router.refresh(); return; } }
      }
      timer = setTimeout(look, 2000);
    };
    timer = setTimeout(look, 1500);
    return () => { over = true; clearTimeout(timer); };
  }, [working, r.id, router]);

  // After sending corrections from far down the page, show what happens now.
  const status = useRef<HTMLDivElement>(null), before = useRef(working);
  useEffect(() => { if (working && !before.current) { player.current?.close(); status.current?.scrollIntoView({ block: "start" }); } before.current = working; }, [working]);

  const [error, setError] = useState(""), [trying, start] = useTransition();
  const retry = () => start(async () => { const a = await retryReel(r.id).catch(() => ({ error: "No answer from the server. Please try again." })); setError(a.error ?? ""); });

  const mustSee = r.notes.filter((n) => n.startsWith(PLEASE_CHECK)).map((n) => n.slice(PLEASE_CHECK.length)), notes = r.notes.filter((n) => !n.startsWith(PLEASE_CHECK));

  // On a phone: title, what is happening, video, everything else. On a large screen the video stays on the left.
  const right = "md:col-start-2";
  return (
    <div className="mt-2 grid items-start gap-5 md:grid-cols-[340px_minmax(0,1fr)] md:grid-rows-[auto_auto_1fr] md:gap-x-10">
      <header className={right}>
        <h1 className="text-2xl md:text-3xl">{r.title}</h1>
        <p className="mt-1 text-soft">{r.when}{` · ${templateName(r.template)}`}{r.seconds && r.version && !working ? ` · ${Math.round(r.seconds)} seconds` : ""}{r.made && live.status === "done" ? ` · made in ${r.made < 90 ? `${r.made} s` : `${Math.round(r.made / 60)} min`}` : ""}</p>
      </header>

      <div ref={status} className={cx("grid scroll-mt-24 gap-4 empty:hidden", right)}>
        {working && <Steps now={live} lost={lost} />}
        {live.status === "failed" && (
          <section className={cx(card, "grid gap-4 p-5 md:p-6")}>
            <h2 className="text-lg">{live.job === "full" ? "Your reel could not be made" : "The corrected reel could not be made"}</h2>
            <Notice look="bad">{live.error}</Notice>
            {live.job === "rerender" && r.video && <p className="text-[15px] text-soft">The video below is still the last finished one.</p>}
            <div className="flex flex-wrap gap-2">
              {r.canRetry && <button type="button" onClick={retry} disabled={trying} className={button.main}>{trying ? <Spinner /> : <RotateCcw aria-hidden className="size-5" />}Retry</button>}
              {live.job === "full" && <Link href="/new" className={r.canRetry ? button.quiet : button.main}>New reel</Link>}
            </div>
            {error && <Notice look="bad">{error}</Notice>}
          </section>)}
        {r.sample && live.status === "done" && <Notice look="wait"><strong>Free test, not a real reel.</strong> The captions are sample text, because the AI did not listen to your video. For real captions, start the editor with <strong>npm run worker</strong> and make a new reel.</Notice>}
        {live.status === "done" && mustSee.length > 0 && <Notice look="wait"><strong>Please check</strong><ul className="mt-1 grid gap-2">{mustSee.map((n, i) => <li key={i} className="first-letter:uppercase">{n}</li>)}</ul></Notice>}
      </div>

      {r.video ? (
        <div className="mx-auto grid w-full max-w-[340px] gap-4 md:sticky md:top-24 md:col-start-1 md:row-span-3 md:row-start-1">
          <Player key={r.version} ref={player} video={r.video} before={r.before} poster={r.poster} title={r.title} />
          {r.full && r.download && <Share key={`share ${r.version}`} video={r.full} download={r.download} name={r.fileName} />}
        </div>
      ) : <div className="hidden aspect-[9/16] w-full place-items-center rounded-3xl border border-line bg-line/60 text-field md:col-start-1 md:row-span-3 md:row-start-1 md:grid"><Film aria-hidden className="size-12" strokeWidth={1.5} /></div>}

      <div className={cx("grid gap-4", right)}>
        {live.status === "done" && notes.length > 0 && (
          <details className={cx(card, "px-5 py-1")}>
            <summary className="flex min-h-12 items-center font-title font-semibold">Good to know <span className="ml-2 rounded-full bg-paper px-2.5 py-0.5 font-sans text-sm font-medium text-soft">{notes.length}</span></summary>
            <ul className="grid list-disc gap-2 pb-4 pl-5 text-[15px] text-soft">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          </details>)}
        {r.credit && live.status === "done" && <Credit text={r.credit} />}
        {r.words && !working && <Fixes key={r.version} reel={r} words={r.words} onPlay={(a, b) => player.current?.play(a, b)} />}
        {r.why && <p className="text-[15px] text-soft">{r.why}</p>}
        {r.costs.length > 0 && (
          <details className={cx(card, "px-5 py-1")}>
            <summary className="flex min-h-12 items-center justify-between font-title font-semibold"><span>AI cost of this reel</span><span className="font-sans tabular-nums">{costText(r.costs.reduce((n, c) => n + c.inr, 0))}</span></summary>
            <ul className="grid gap-3 pb-4 text-[15px]">
              {r.costs.map((c, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span className="min-w-0"><span className="block">{c.what}</span><span className="block text-sm text-soft">{c.note && !c.inr ? `${c.who} ${c.note}` : `${c.who}${c.seconds === null ? "" : `, ${Math.round(c.seconds)} s`}${c.note && `. ${c.note}`}`}</span></span>
                  <span className="shrink-0 tabular-nums">{costText(c.inr)}</span>
                </li>))}
            </ul>
          </details>)}
      </div>
    </div>
  );
}

/** Some music asks for a line in the caption of the post. */
function Credit({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={cx(card, "grid gap-3 p-5")}>
      <div><h2 className="text-lg">Music credit</h2><p className="mt-0.5 text-[15px] text-soft">Please put this text into the caption when you post the reel.</p></div>
      <p className="whitespace-pre-line rounded-2xl bg-paper px-4 py-3 text-sm wrap-anywhere">{text}</p>
      <button type="button" onClick={() => navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); })} className={cx(button.quiet, "justify-self-start")}>{copied ? <><Check aria-hidden className="size-5 text-good" />Copied</> : <><Copy aria-hidden className="size-5" />Copy text</>}</button>
    </div>
  );
}
