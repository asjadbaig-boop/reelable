import { Check, WifiOff } from "lucide-react";
import { Bar, card, cx, Notice, Spinner } from "@/components/ui.tsx";
import type { Progress } from "@/lib/view.ts";
import { about, FULL, jobSeconds, RERENDER, STEPS, stepSeconds } from "../../../../../shared/reels.ts";

const big = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "15 s", rounded to 5 seconds, because it is only what is usual. */
const short = (seconds: number) => `${Math.max(5, Math.round(seconds / 5) * 5)} s`;

/** What happens right now, and what is still to come. */
export function Steps({ now, lost }: { now: Progress; lost: boolean }) {
  const steps = now.job === "full" ? FULL : RERENDER, at = now.status === "working" ? Math.max(0, steps.indexOf(now.step as (typeof steps)[number])) : -1;
  const title = now.status === "working" ? now.job === "full" ? "Your reel is being made" : "Your corrections are being put in" : now.error ? "Trying again soon" : now.online ? "Waiting for its turn" : "Waiting for the editor";
  const all = jobSeconds(now.job, now.length), time = at < 0 ? `This takes ${about(all)}.` : `${big(about(all * (1 - now.progress / 100)))} left.`;
  return (
    <section className={cx(card, "grid gap-5 p-5 md:p-6")}>
      <div className="grid gap-3">
        <div className="flex items-baseline justify-between gap-4"><h2 className="text-lg">{title}</h2>{at >= 0 && <span className="font-title text-lg font-semibold text-accent tabular-nums">{now.progress}%</span>}</div>
        <Bar value={at >= 0 ? now.progress : 0} label="Progress" />
        <p className="text-[15px] text-soft">{time} You can close this page, the work goes on.</p>
      </div>
      {now.status === "queued" && now.error && <Notice look="wait">{now.error.replace(/ (Press Retry|Try again in a few minutes)\./, "")} It is tried again by itself in about a minute.</Notice>}
      {!now.online && <Notice look="wait">The editor is offline. {now.status === "working" ? "The work goes on" : "Your reel starts"} as soon as the editor is back.</Notice>}
      {lost && <p role="status" className="flex items-center gap-2 text-[15px] text-wait"><WifiOff aria-hidden className="size-5" />No connection right now. Trying again ...</p>}
      <ol className="grid gap-3">
        {steps.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined} className={cx("flex items-center gap-3 text-[15px]", i === at ? "font-semibold" : i > at && "text-soft")}>
            <span className={cx("grid size-6 shrink-0 place-items-center rounded-full", i < at ? "bg-good-pale text-good" : i === at ? "text-accent" : "border border-line")}>{i < at ? <Check aria-label="Done:" className="size-4" /> : i === at && <Spinner />}</span>
            <span className="grow">{STEPS[s].label}</span>
            {i >= at && now.online && <span className="shrink-0 text-sm font-normal text-soft tabular-nums"><span className="sr-only">usually </span>{short(stepSeconds(s, now.length))}</span>}
          </li>))}
      </ol>
    </section>
  );
}
