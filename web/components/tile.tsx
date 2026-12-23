import { Check, CircleAlert, Clock, Film } from "lucide-react";
import Link from "next/link";
import type { Tile } from "@/lib/view.ts";
import { costText } from "../../shared/money.ts";
import { Bar, cx, Spinner } from "./ui.tsx";

const BADGE = "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold";

/** The state of a reel: always an icon and a word, never only a colour. */
export function Badge({ reel: r }: { reel: Pick<Tile, "status" | "progress" | "job" | "retrying"> }) {
  if (r.status === "done") return <span className={cx(BADGE, "bg-good-pale text-good")}><Check aria-hidden className="size-3.5" />Ready</span>;
  if (r.status === "failed") return <span className={cx(BADGE, "bg-bad-pale text-bad")}><CircleAlert aria-hidden className="size-3.5" />Stopped</span>;
  if (r.status === "queued") return <span className={cx(BADGE, "bg-wait-pale text-wait")}><Clock aria-hidden className="size-3.5" />{r.retrying ? "Trying again soon" : "Waiting"}</span>;
  return <span className={cx(BADGE, "bg-accent-pale text-accent-deep")}><Spinner className="size-3.5" />{r.job === "full" ? "Editing" : "Updating"} {r.progress}%</span>;
}

export function ReelTile({ reel: r, first }: { reel: Tile; first: boolean }) {
  return (
    <li>
      <Link href={`/reels/${r.id}`} className="group block rounded-2xl">
        <div className="relative aspect-[9/16] overflow-hidden rounded-2xl border border-line bg-line/60">
          {/* The picture has its final size already, and its address is private. */}
          {r.picture ? <img src={r.picture} alt="" loading={first ? "eager" : "lazy"} decoding="async" className={cx("size-full object-cover transition duration-300 group-hover:scale-[1.02]", r.status !== "done" && "opacity-60")} />
            : <div className="grid size-full place-items-center text-field"><Film aria-hidden className="size-10" strokeWidth={1.5} /></div>}
          <div className="absolute inset-x-2 bottom-2 grid justify-items-start gap-2"><Badge reel={r} />{r.status === "working" && <Bar value={r.progress} label="Progress" className="w-full" />}</div>
        </div>
        <p className="mt-2.5 truncate text-[15px] font-semibold">{r.title}</p>
        {r.about && <p className="truncate text-sm">{r.about}</p>}
        <p className="text-sm text-soft">{r.when}{r.cost > 0 && <span className="tabular-nums"><span className="sr-only">, AI cost</span> · {costText(r.cost)}</span>}</p>
      </Link>
    </li>
  );
}
