import Link from "next/link";
import type { ReactNode } from "react";
import { HeaderLinks, TabBar } from "@/components/nav.tsx";
import { Refresher } from "@/components/refresher.tsx";
import { cx, Mark } from "@/components/ui.tsx";
import { UploadBar } from "@/components/upload-bar.tsx";
import { me } from "@/lib/session.ts";
import { news } from "@/lib/view.ts";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { online, working, news: text } = await news(await me());
  return (
    <>
      <Refresher news={text} working={working} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-card focus:px-4 focus:py-3">Skip to the content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-6 px-4 md:px-6">
          <Link href="/" className="flex min-h-11 items-center gap-2.5 font-title text-lg font-semibold tracking-tight"><Mark />Reelable</Link>
          <HeaderLinks />
          <span role="status" className="ml-auto inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1.5 text-[13px] font-medium">
            <span aria-hidden className={cx("size-2 rounded-full", online ? "bg-good" : "bg-field")} />{online ? "Editor online" : "Editor offline"}
          </span>
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-32 pt-6 md:px-6 md:pb-16 md:pt-10"><UploadBar />{children}</main>
      <TabBar />
    </>
  );
}
