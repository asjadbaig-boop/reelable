// The forms every AI answer and every owner file must match. Words are referred to by number, never by time,
// so the AI cannot place something in the middle of a word.
import { z } from "zod";
import { TEMPLATE_IDS } from "./reels.ts";

const text = z.string().trim().default("");
/** What the owner typed. Empty means hidden. Nothing in a reel may say more than this. */
export const Brand = z.object({ businessName: text, price: text, offer: text, phone: text, address: text }).strict();
export type Brand = z.infer<typeof Brand>;

const wordNo = z.int().min(1);
const words = { fromWord: wordNo, toWord: wordNo };

/** What is in the video, seen by Gemini or, when Google is busy, by Claude. */
export const Analysis = z.object({
  summary: z.string(),
  weakTakes: z.array(z.object({ ...words, kind: z.enum(["repeat", "mistake", "weak"]), reason: z.string(), sure: z.number().min(0).max(1) })),
  productVisible: z.array(z.object({ start: z.number(), end: z.number(), what: z.string() })),
  /** `match`: does the photo show what the video is about? */
  photos: z.array(z.object({ photo: z.int().min(1), shows: z.string(), match: z.enum(["yes", "no", "unclear"]), why: z.string() })),
  concerns: z.array(z.string()),
});
export type Analysis = z.infer<typeof Analysis>;

export const CALLS = ["DM us to order", "Message us to order", "Comment to order", "Visit our shop today"] as const;

/** Claude: how to edit. It picks building blocks and places; it never writes prices, offers or claims. */
export const Plan = z.object({
  hook: z.object({ show: z.enum(["offer", "price", "quote"]), ...words,
    /** A small line above the hook, in the speaker's own words. 0 and 0 = none. */
    kickerFrom: z.int().min(0), kickerTo: z.int().min(0) }),
  removeWeakTakes: z.array(z.int().min(1)),
  /** Big product scene: product, price tag, offer badge, and the speaker in their own window. */
  showcases: z.array(z.object({ photo: z.int().min(1), ...words, priceAtWord: wordNo, offerAtWord: wordNo })),
  /** Price tag and offer badge below the speaker's face. */
  offerStrips: z.array(z.object({ ...words, show: z.enum(["price", "offer", "both"]) })),
  /** A few spoken words shown large in place of the caption. */
  heroWords: z.array(z.object({ ...words, icon: z.enum(["place", "star", "none"]) })),
  zooms: z.array(z.object({ ...words, kind: z.enum(["punch", "slow"]) })),
  highlightWords: z.array(wordNo),
  callToAction: z.enum(CALLS),
  reason: z.string(),
});
export type Plan = z.infer<typeof Plan>;

/** Plans saved before 2026-12-22 evening had simple product cards. They can still be drawn. */
export function upgradePlan(p: any): unknown {
  if (!p?.productCards) return p;
  const { productCards, zooms, hook, ...rest } = p;
  return { ...rest, hook: { kickerFrom: 0, kickerTo: 0, ...hook }, offerStrips: [], heroWords: [],
    zooms: zooms.map((z: object) => ({ kind: "slow", ...z })),
    showcases: productCards.map((c: any) => ({ ...c, priceAtWord: c.fromWord, offerAtWord: c.fromWord })) };
}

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
  /** The look. The plan is the same for all of them, so it can be changed at any time. */
  template: z.enum(TEMPLATE_IDS).default("new_arrival"),
  plan: Plan,
  grade: Grade,
  music: z.object({
    on: z.boolean(), file: z.string(),
    startSeconds: z.number().min(0),
    /** Loudness. The voice is at -16; lower numbers are quieter. */
    underSpeech: z.number().min(-50).max(-20), endCard: z.number().min(-40).max(-14),
  }),
  effects: z.object({ on: z.boolean(), volume: z.number().min(0).max(3) }).default({ on: true, volume: 1 }),
});
export type Edit = z.infer<typeof Edit>;
