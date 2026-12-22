import { ChevronRight, LogOut, Plus, Store } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { button, card, cx, Empty } from "@/components/ui.tsx";
import { logout } from "@/lib/actions.ts";
import { viewLink } from "@/lib/files.ts";
import { me, must } from "@/lib/session.ts";
import { LANGUAGES, type Speaker } from "../../../../shared/reels.ts";

export const metadata: Metadata = { title: "Businesses" };

export default async function Businesses() {
  const { db, email } = await me(), rows = await must("list your businesses", db.from("businesses").select("id, name, phone, language, logo_key").order("name"));
  const all = await Promise.all(rows.map(async (b) => ({ ...b, logo: await viewLink(b.logo_key) })));
  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="flex items-end justify-between gap-4">
        <div><h1 className="text-2xl md:text-3xl">Businesses</h1><p className="mt-1 text-soft">Saved once, used in every reel.</p></div>
        {all.length > 0 && <Link href="/businesses/new" className={`${button.main} shrink-0`}><Plus aria-hidden className="size-5" />Add</Link>}
      </div>
      {all.length ? (
        <ul className={cx(card, "divide-y divide-line overflow-hidden")}>
          {all.map((b) => (
            <li key={b.id}>
              <Link href={`/businesses/${b.id}`} className="flex min-h-20 items-center gap-4 px-4 py-3 transition hover:bg-paper md:px-5">
                <span className="grid size-13 shrink-0 place-items-center overflow-hidden rounded-2xl border border-line bg-white text-soft">{b.logo ? <img src={b.logo} alt="" className="size-full object-contain p-1" /> : <Store aria-hidden className="size-6" />}</span>
                <span className="min-w-0 grow"><span className="block truncate font-semibold">{b.name}</span><span className="block truncate text-sm text-soft">{[b.phone, LANGUAGES[b.language as Speaker]].filter(Boolean).join(" · ")}</span></span>
                <ChevronRight aria-hidden className="size-5 shrink-0 text-field" />
              </Link>
            </li>))}
        </ul>
      ) : (
        <Empty icon={<Store aria-hidden className="size-7" />} title="No businesses yet" action={<Link href="/businesses/new" className={button.main}><Plus aria-hidden className="size-5" />Add a business</Link>}>Save the name, logo and phone number once. Then you only choose the business when you make a reel.</Empty>
      )}
      <section aria-label="Account" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 text-[15px]">
        <p className="min-w-0 text-soft wrap-anywhere">Logged in as {email}</p>
        <form action={logout}><button type="submit" className="inline-flex min-h-11 items-center gap-2 rounded-xl font-semibold hover:text-accent"><LogOut aria-hidden className="size-5" />Log out</button></form>
      </section>
    </div>
  );
}
