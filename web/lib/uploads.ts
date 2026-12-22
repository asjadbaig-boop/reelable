// Uploads go straight from the phone to the private bucket. This part gives out the links and checks what arrived.
import "server-only";
import { z } from "zod";
import { endingOf, LIMITS, typeOf } from "../../shared/reels.ts";
import { PART_BYTES, partsOf, StorageError } from "../../shared/storage.ts";
import { Refusal, type Me } from "./api.ts";
import { storage } from "./files.ts";

export const WhichUpload = z.object({ key: z.string().max(200), uploadId: z.string().max(2000).nullable(), size: z.number().int().positive().max(LIMITS.videoBytes) });
/** Long enough for a large video over a slow connection. */
const PART_SECONDS = 6 * 3600;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";

/** Only files of this user can be touched, and those of a reel only until it is sent. */
export async function mustBeMine(me: Me, key: string) {
  const reel = new RegExp(`^${me.id}/(?:reels/(${UUID})/(?:raw|logo|photo-${UUID})|businesses/${UUID})\\.\\w{3,4}$`).exec(key);
  if (!reel) throw new Refusal("This file does not belong to you.", 403);
  if (reel[1]) await mustBeOpen(me, reel[1]);
}
export async function mustBeOpen(me: Me, id: string) {
  const { data } = await me.db.from("reels").select("id").eq("id", id).eq("status", "uploading").maybeSingle();
  if (!data) throw new Refusal("This reel was already sent. Please start a new one.", 409);
}

const NewUpload = z.object({ kind: z.enum(["raw", "photo", "logo", "business"]), reelId: z.uuid().nullable(), name: z.string().max(300), type: z.string().max(100), size: z.number().int() });

export async function startUpload(me: Me, body: unknown) {
  const { kind, reelId, name, type, size } = NewUpload.parse(body), video = kind === "raw", most = video ? LIMITS.videoBytes : LIMITS.pictureBytes;
  const ending = endingOf(video ? "video" : kind === "photo" ? "picture" : "logo", name, type);
  if (!ending) throw new Refusal(video ? "Please choose a video (MP4 or MOV)." : kind === "photo" ? "Please choose a picture (JPG, PNG, WebP or HEIC)." : "Please choose a logo as PNG, JPG or WebP.");
  if (size < 1) throw new Refusal("This file is empty.");
  if (size > most) throw new Refusal(`This file is too large. The limit is ${most / 1024 / 1024} MB.`);
  if (kind !== "business") await mustBeOpen(me, reelId ?? "");
  const key = kind === "business" ? `${me.id}/businesses/${crypto.randomUUID()}.${ending}` : `${me.id}/reels/${reelId}/${kind === "photo" ? `photo-${crypto.randomUUID()}` : kind}.${ending}`;
  const uploadId = size > PART_BYTES ? await storage().startParts(key, typeOf(ending)) : null;
  return { key, uploadId, type: typeOf(ending), links: await linksFor(key, uploadId, Array.from({ length: uploadId ? partsOf(size) : 1 }, (_, i) => i + 1)) };
}

/** One link for each part number. A small file is one single part. */
const linksFor = async (key: string, uploadId: string | null, parts: number[]) =>
  Object.fromEntries(await Promise.all(parts.map(async (n) => [n, await (uploadId ? storage().partLink(key, uploadId, n, PART_SECONDS) : storage().link(key, { method: "PUT" }))] as const)));

/** Puts the parts together, or says which ones are missing, with new links for them. The bucket is asked, not the phone. */
export async function finishUpload(me: Me, body: unknown): Promise<{ missing: number[]; links: Record<string, string> }> {
  const { key, uploadId, size } = WhichUpload.parse(body);
  await mustBeMine(me, key);
  let missing: number[] = [];
  if (uploadId) {
    const there = await storage().parts(key, uploadId).catch((e) => { if (e instanceof StorageError && e.status === 404) return null; throw e; });
    if (there) {
      const n = partsOf(size), right = there.filter((p) => p.n <= n && p.bytes === (p.n < n ? PART_BYTES : size - (n - 1) * PART_BYTES));
      missing = Array.from({ length: n }, (_, i) => i + 1).filter((i) => !right.some((p) => p.n === i));
      if (!missing.length) { await storage().finishParts(key, uploadId, right.sort((a, b) => a.n - b.n)); return { missing, links: {} }; }
    }
    // The upload is not known any more: it was finished before and only the answer got lost, or it is too old.
    else if (await storage().size(key) !== size) throw new Refusal("This upload is too old to go on. Please choose the file again.", 410);
  } else if (await storage().size(key) !== size) missing = [1];
  return { missing, links: await linksFor(key, uploadId, missing) };
}

/** The user took a file out again. */
export async function dropUpload(me: Me, body: unknown) {
  const { key, uploadId } = WhichUpload.omit({ size: true }).parse(body);
  await mustBeMine(me, key);
  if (uploadId) await storage().cancelParts(key, uploadId);
  // A logo that a business already uses stays.
  const { data } = await me.db.from("businesses").select("id").eq("logo_key", key).limit(1);
  if (!data?.length) await storage().remove(key);
  return {};
}
