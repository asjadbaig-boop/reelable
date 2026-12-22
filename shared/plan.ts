// The forms every AI answer and every owner file must match. Words are referred to by number, never by time,
// so the AI cannot place something in the middle of a word.
import { z } from "zod";

const text = z.string().trim().default("");
/** What the owner typed. Empty means hidden. Nothing in a reel may say more than this. */
export const Brand = z.object({ businessName: text, price: text, offer: text, phone: text }).strict();
export type Brand = z.infer<typeof Brand>;

const wordNo = z.int().min(1);
const words = { fromWord: wordNo, toWord: wordNo };

/** Gemini: what is in the video. */
export const Analysis = z.object({
  summary: z.string(),
  hook: z.object({ ...words, reason: z.string() }),
  weakTakes: z.array(z.object({ ...words, kind: z.enum(["repeat", "mistake", "weak"]), reason: z.string(), sure: z.number().min(0).max(1) })),
  productVisible: z.array(z.object({ start: z.number(), end: z.number(), what: z.string() })),
  highlightWords: z.array(wordNo),
  photos: z.array(z.object({ photo: z.int().min(1), description: z.string() })),
  concerns: z.array(z.string()),
});
export type Analysis = z.infer<typeof Analysis>;

export const CALLS = ["DM us to order", "Message us to order", "Comment to order"] as const;

/** Claude: how to edit. It chooses places; it never writes prices, offers or claims. */
export const Plan = z.object({
  hook: z.object({ show: z.enum(["offer", "price", "quote"]), ...words }),
  removeWeakTakes: z.array(z.int().min(1)),
  productCards: z.array(z.object({ photo: z.int().min(1), ...words })),
  zooms: z.array(z.object(words)),
  highlightWords: z.array(wordNo),
  callToAction: z.enum(CALLS),
  reason: z.string(),
});
export type Plan = z.infer<typeof Plan>;

export const Grade = z.object({
  on: z.boolean(),
  /** 1 = unchanged, 1.1 = 10% brighter. */
  exposure: z.number().min(0.7).max(1.4),
  contrast: z.number().min(0.8).max(1.3),
  /** 0 = unchanged, above 0 warmer, below 0 cooler. */
  warmth: z.number().min(-0.15).max(0.15),
  saturation: z.number().min(0.8).max(1.2),
});
export type Grade = z.infer<typeof Grade>;

/** edit.json: everything the owner may change by hand before a free re-render. */
export const Edit = z.object({
  plan: Plan,
  grade: Grade,
  music: z.object({
    on: z.boolean(), file: z.string(),
    startSeconds: z.number().min(0),
    /** Loudness. The voice is at -16; lower numbers are quieter. */
    underSpeech: z.number().min(-50).max(-20), endCard: z.number().min(-40).max(-14),
  }),
});
export type Edit = z.infer<typeof Edit>;
