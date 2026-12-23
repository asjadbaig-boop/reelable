import { Clapperboard, Plus } from "lucide-react";
import Link from "next/link";
import { ReelTile } from "@/components/tile.tsx";
import { button, Empty } from "@/components/ui.tsx";
import { me, must } from "@/lib/session.ts";
import { monthCost, tiles } from "@/lib/view.ts";
import { costText } from "../../../shared/money.ts";

const STEP = 24;

export default async function Home({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await me(), show = Math.min(480, Math.max(STEP, Number((await searchParams).show) || STEP));
  const [{ tiles: reels, more }, spent, today, { daily_reel_limit: most }] = await Promise.all([tiles(user, show), monthCost(user), must("count today's reels", user.db.rpc("reels_today")), must("read the limit", user.db.from("settings").select("daily_reel_limit").single())]);
  return (
    <>
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl">Your reels</h1>
          <p className="mt-1 text-soft">{today} of {most} reels made today</p>
          <p className="text-soft">AI cost in {spent.month}: <span className="font-semibold text-ink tabular-nums">{costText(spent.inr)}</span></p>
        </div>
        <Link href="/new" className={`${button.main} shrink-0`}><Plus aria-hidden className="size-5" />New reel</Link>
      </div>
      {reels.length ? (
        <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4">{reels.map((r, i) => <ReelTile key={r.id} reel={r} first={i < 4} />)}</ul>
      ) : (
        <Empty icon={<Clapperboard aria-hidden className="size-7" />} title="No reels yet" action={<Link href="/new" className={button.main}>Make your first reel</Link>}>
          <ol className="mt-1 grid gap-3 text-left">
            {["Film someone in your shop who talks about one product, for 20 to 60 seconds. Hold the phone upright and stay close.", "Upload the video here and type the price and the offer.", "Get a finished reel with captions a few minutes later, ready for Instagram."].map((t, i) => (
              <li key={t} className="flex gap-3"><span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-pale text-sm font-semibold text-accent-deep">{i + 1}</span>{t}</li>))}
          </ol>
        </Empty>
      )}
      {more && <div className="mt-8 text-center"><Link href={`/?show=${show + STEP}`} scroll={false} className={button.quiet}>Show older reels</Link></div>}
    </>
  );
}
