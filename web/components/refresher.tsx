"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Keeps every page fresh while someone is looking. It asks for a short text that changes with every news (see `news` in lib/view.ts),
 * and only then loads the page's data again. Without a connection it does nothing: loading then would replace the page by an error, together with a running upload.
 */
export function Refresher({ news, working }: { news: string; working: boolean }) {
  const router = useRouter(), known = useRef(news), seconds = working ? 4 : 20;
  useEffect(() => { known.current = news; }, [news]);
  useEffect(() => {
    let last = Date.now();
    const look = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < seconds * 1000 - 100) return;
      last = Date.now();
      const now = await fetch("/api/reels", { cache: "no-store" }).then((r) => r.ok ? r.json() : null, () => null) as { news: string } | null;
      if (now && now.news !== known.current) { known.current = now.news; router.refresh(); }
    };
    const timer = setInterval(look, seconds * 1000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, [router, seconds]);
  return null;
}
