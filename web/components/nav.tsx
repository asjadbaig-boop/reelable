"use client";
import { Clapperboard, Plus, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui.tsx";

const PLACES = [
  { to: "/", name: "Reels", icon: Clapperboard, here: (p: string) => p === "/" || p.startsWith("/reels") },
  { to: "/new", name: "New reel", icon: Plus, here: (p: string) => p === "/new" },
  { to: "/businesses", name: "Businesses", icon: Store, here: (p: string) => p.startsWith("/businesses") },
];

/** At the bottom on a phone, where the thumb is. */
export function TabBar() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="mx-auto grid max-w-md grid-cols-3">
        {PLACES.map(({ to, name, icon: Icon, here }) => (
          <li key={to}>
            <Link href={to} aria-current={here(path) ? "page" : undefined} className={cx("flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium", here(path) ? "text-accent" : "text-soft")}>
              {to === "/new" ? <span className="grid h-7 w-12 place-items-center rounded-full bg-accent text-white"><Icon aria-hidden className="size-5" /></span> : <Icon aria-hidden className="size-6" />}
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** In the header on larger screens. */
export function HeaderLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="hidden gap-1 md:flex">
      {PLACES.map(({ to, name, here }) => (
        <Link key={to} href={to} aria-current={here(path) ? "page" : undefined} className={cx("flex min-h-11 items-center rounded-xl px-4 text-[15px] font-medium transition", here(path) ? "bg-accent-pale text-accent-deep" : "text-soft hover:text-ink")}>{name}</Link>
      ))}
    </nav>
  );
}
