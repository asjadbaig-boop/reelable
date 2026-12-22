// GET: is there something new? POST: open an empty reel, so its files have a place to go to.
import { route } from "@/lib/api.ts";
import { must } from "@/lib/session.ts";
import { news } from "@/lib/view.ts";

export const GET = route(async ({ me }) => ({ news: (await news(me)).news }));

export const POST = route(async ({ me }) => {
  const id = crypto.randomUUID();
  await must("open a reel", me.db.from("reels").insert({ id }).select("id").single());
  return { id };
});
