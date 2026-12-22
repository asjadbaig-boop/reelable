// Errors the owner can read, and the way a job tells how it is going.
import { INR_PER_USD } from "../../shared/prices.ts";
import type { Step } from "../../shared/reels.ts";
import type { Usage } from "./gemini.ts";

/**
 * An error in plain words. The first line is for the owner, more lines are details for the window of the worker.
 * `again`: trying again by itself may help and costs nothing extra. `usage`: what was paid although nothing usable came back.
 */
export class Plain extends Error {
  again: boolean; usage: Usage[];
  constructor(message: string, o: { again?: boolean; usage?: Usage[]; cause?: unknown } = {}) {
    super(message, { cause: o.cause }); this.usage = o.usage ?? []; this.again = (o.again ?? false) && !this.usage.length;
  }
}

/** What the reel page shows when a job stopped, and after how many seconds the worker tries again by itself (null = it does not). */
export function explain(e: unknown): { text: string; retryIn: number | null } {
  if ((e as NodeJS.ErrnoException)?.code === "ENOSPC" || /no space left on device/i.test(String(e))) return { text: "The disk of the editing computer is full. Free some space, then press Retry.", retryIn: null };
  if (e instanceof Plain && e.usage.length) {
    const inr = e.usage.reduce((n, u) => n + u.costUsd, 0) * INR_PER_USD;
    return { text: `The AI gave an answer that could not be used (it cost ₹${inr.toFixed(2)}). Press Retry to ask again. That costs about the same once more.`, retryIn: null };
  }
  if (e instanceof Plain) return { text: e.message.split("\n")[0], retryIn: e.again ? 180 : null };
  // Something nobody expected, such as a crash while drawing. Paid answers are remembered, so a new try is free.
  return { text: "Something went wrong while making this reel. Press Retry. The details are in the window where the editor runs.", retryIn: 20 };
}

/** One paid answer. `paidNow` is false when a saved answer was used again. */
export type Cost = { service: string; what: string; inr: number; paidNow: boolean; seconds?: number; note?: string };
/** Whoever wants to follow a job: the worker for the web app. On the command line the printed lines are enough. */
export type Listener = { step?: (step: Step, part: number) => void; paid?: (c: Cost) => void };
