import { ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { viewLink } from "@/lib/files.ts";
import { me } from "@/lib/session.ts";
import { BusinessForm } from "./form.tsx";

export const metadata: Metadata = { title: "Business" };

/** The address /businesses/new adds one. */
export default async function Business({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, { db } = await me();
  const { data: b } = z.uuid().safeParse(id).success ? await db.from("businesses").select("id, name, phone, language, logo_key").eq("id", id).maybeSingle() : { data: null };
  if (!b && id !== "new") notFound();
  return (
    <div className="mx-auto max-w-xl">
      <Link href="/businesses" className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl pr-3 text-[15px] font-medium text-soft hover:text-ink"><ChevronLeft aria-hidden className="size-5" />Businesses</Link>
      <h1 className="mb-6 mt-2 text-2xl md:text-3xl">{b ? b.name : "Add a business"}</h1>
      <BusinessForm id={b?.id ?? null} name={b?.name ?? ""} phone={b?.phone ?? ""} language={b?.language ?? "hindi"} logoKey={b?.logo_key ?? null} logo={b ? await viewLink(b.logo_key) : null} />
    </div>
  );
}
