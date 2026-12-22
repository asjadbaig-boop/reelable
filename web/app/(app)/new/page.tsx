import type { Metadata } from "next";
import { Notice } from "@/components/ui.tsx";
import { viewLink } from "@/lib/files.ts";
import { me, must } from "@/lib/session.ts";
import { NewReel, type SavedBusiness } from "./form.tsx";

export const metadata: Metadata = { title: "New reel" };

export default async function New() {
  const { db } = await me();
  const [rows, today, { daily_reel_limit: most }, online, { data: last }] = await Promise.all([
    must("list your businesses", db.from("businesses").select("id, name, phone, language, logo_key").order("name")), must("count today's reels", db.rpc("reels_today")),
    must("read the limit", db.from("settings").select("daily_reel_limit").single()), must("ask for the editor", db.rpc("editor_online")),
    db.from("reels").select("business_id").not("business_id", "is", null).order("submitted_at", { ascending: false }).limit(1)]);
  const businesses: SavedBusiness[] = await Promise.all(rows.map(async (b) => ({ id: b.id, name: b.name, phone: b.phone, language: b.language, logo: await viewLink(b.logo_key) })));
  // The one that was used last comes first.
  businesses.sort((a, b) => Number(b.id === last?.[0]?.business_id) - Number(a.id === last?.[0]?.business_id));
  const full = (today as number) >= most;
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl md:text-3xl">New reel</h1>
      <p className="mt-1 text-soft">{today as number} of {most} reels made today</p>
      {full && <Notice look="wait" className="mt-5">Today's limit is reached. You can prepare the next reel now and send it tomorrow.</Notice>}
      {!online && !full && <Notice look="wait" className="mt-5">The editor is offline right now. You can send your reel anyway, it starts as soon as the editor is back.</Notice>}
      <NewReel businesses={businesses} full={full} />
    </div>
  );
}
