// GET: how far a reel is. PUT: "Make my reel", all files are there.
import { z } from "zod";
import { Details, LIMITS, TEMPLATES } from "../../../../../shared/reels.ts";
import { Refusal, route } from "@/lib/api.ts";
import { storage } from "@/lib/files.ts";
import { must, plainError } from "@/lib/session.ts";
import { mustBeMine } from "@/lib/uploads.ts";
import type { Progress } from "@/lib/view.ts";

type Params = { id: string };
const Id = z.uuid();

export const GET = route<Params>(async ({ me, params }) => {
  const id = Id.safeParse(params.id), row = id.success && (await me.db.from("reels").select("status, job, step, progress, error, video_seconds").eq("id", id.data).maybeSingle()).data;
  if (!row) throw new Refusal("This reel was not found.", 404);
  const { video_seconds: length, ...now } = row;
  return { ...now, length, online: await must("ask for the editor", me.db.rpc("editor_online")) } satisfies Progress;
});

const NewReel = Details.extend({
  businessId: z.uuid().nullable(), keepBusiness: z.boolean(), music: z.boolean(),
  template: z.enum(TEMPLATES.filter((t) => t.ready).map((t) => t.id) as ["new_arrival"]),
  rawKey: z.string(), logoKey: z.string().nullable(), photoKeys: z.array(z.string()).max(LIMITS.photos),
});

export const PUT = route<Params>(async ({ me, params, body }) => {
  const id = Id.parse(params.id), r = NewReel.parse(body), folder = `${me.id}/reels/${id}/`;
  const files = [r.rawKey, ...r.photoKeys, ...(r.logoKey ? [r.logoKey] : [])];
  if (files.some((k) => !k.startsWith(folder))) throw new Refusal("A file does not belong to this reel. Please choose the files again.");
  await mustBeMine(me, r.rawKey);
  await Promise.all(files.map(async (k) => {
    const size = await storage().size(k);
    if (!size) throw new Refusal("A file did not arrive. Please choose it again.");
    if (size > (k === r.rawKey ? LIMITS.videoBytes : LIMITS.pictureBytes)) throw new Refusal("A file is too large.");
  }));

  let { businessId, logoKey } = r;
  if (businessId) {
    const { data: b } = await me.db.from("businesses").select("logo_key").eq("id", businessId).maybeSingle();
    if (!b) throw new Refusal("This business was not found. Please choose it again.");
    // The reel keeps its own copy, so it can be corrected even after the business got a new logo.
    if (b.logo_key) await storage().copy(b.logo_key, logoKey = `${folder}logo.${b.logo_key.split(".").at(-1)}`);
  } else if (r.keepBusiness && r.businessName) {
    const { data: known } = await me.db.from("businesses").select("id").eq("name", r.businessName).limit(1);
    if (known?.length) businessId = known[0].id;
    else {
      const own = logoKey && `${me.id}/businesses/${crypto.randomUUID()}.${logoKey.split(".").at(-1)}`;
      if (own) await storage().copy(logoKey!, own);
      businessId = (await must("save the business", me.db.from("businesses").insert({ name: r.businessName, phone: r.phone, logo_key: own }).select("id").single())).id;
    }
  }
  // The database still has a place for a language. Nobody reads it, because the captions are always in English.
  const { error } = await me.db.rpc("submit_reel", {
    p_id: id, p_business_id: businessId, p_business_name: r.businessName, p_phone: r.phone, p_price: r.price, p_offer: r.offer,
    p_language: "hindi", p_template: r.template, p_music_on: r.music, p_raw_key: r.rawKey, p_logo_key: logoKey, p_photo_keys: r.photoKeys });
  if (error) { if (error.code !== "P0001") console.error(error); throw new Refusal(plainError(error)); }
  return { businessId };
});
