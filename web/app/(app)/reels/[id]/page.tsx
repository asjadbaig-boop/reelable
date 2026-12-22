import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { z } from "zod";
import { me } from "@/lib/session.ts";
import { reelView } from "@/lib/view.ts";
import { ReelPage } from "./reel.tsx";

type Props = { params: Promise<{ id: string }> };
const load = cache(async (id: string) => z.uuid().safeParse(id).success ? reelView(await me(), id) : null);

export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: (await load((await params).id))?.title ?? "Reel" }; }

export default async function Page({ params }: Props) {
  const reel = await load((await params).id);
  if (!reel) notFound();
  return (
    <>
      <Link href="/" className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl pr-3 text-[15px] font-medium text-soft hover:text-ink"><ChevronLeft aria-hidden className="size-5" />Your reels</Link>
      <ReelPage key={reel.id} reel={reel} />
    </>
  );
}
