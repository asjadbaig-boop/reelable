"use client";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { partOf, secondsLeft, uploads, useDraft } from "@/lib/draft.ts";
import { about } from "../../shared/reels.ts";
import { Bar, card, cx } from "./ui.tsx";

/** While files are on their way and you look at another page. Also brings you to the new reel once it is sent. */
export function UploadBar() {
  const d = useDraft(), path = usePathname(), router = useRouter(), raw = d.uploads.find((u) => u.kind === "raw");
  useEffect(() => {
    if (!d.sent) return;
    if (path === "/new") router.push(`/reels/${d.sent}`); else router.refresh();
    uploads.seen();
  }, [d.sent, path, router]);
  if (!raw || path === "/new") return null;
  const stuck = d.uploads.find((u) => u.state === "stuck") || d.error, part = Math.floor(partOf(d.uploads) * 100), done = d.uploads.every((u) => u.state === "done"), left = secondsLeft(d.uploads);
  return (
    <Link href="/new" className={cx(card, "mb-5 flex items-center gap-4 px-4 py-3")}>
      <div className="grid min-w-0 grow gap-2">
        <p className={cx("truncate text-[15px] font-medium", stuck && "text-bad")}>{stuck ? "The upload needs your help" : done ? d.sending ? "Sending your reel ..." : "Your new reel is not sent yet" : `Uploading your new reel, ${part}%${left === null ? "" : `, ${about(left)} left`}`}</p>
        {!done && <Bar value={part} label="Upload" />}
      </div>
      <ArrowRight aria-hidden className="size-5 shrink-0 text-soft" />
    </Link>
  );
}
