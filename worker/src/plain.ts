// Errors the owner can read, and the way a job tells how it is going.
import { INR_PER_USD } from "../../shared/prices.ts";
import type { Step } from "../../shared/reels.ts";
import type { Usage } from "./gemini.ts";

/**
 * An error in plain words. The first line is for the owner, more lines are details for the window of the worker.
 * `again`: trying again by itself may help and costs nothing extra. `usage`: who was asked although nothing usable came back, and what that cost. It can have cost nothing.
 */
export class Plain extends Error {
  again: boolean; usage: Usage[];
  get inr() { return this.usage.reduce((n, u) => n + u.costUsd, 0) * INR_PER_USD; }
  constructor(message: string, o: { again?: boolean; usage?: Usage[]; cause?: unknown } = {}) {
    super(message, { cause: o.cause }); this.usage = o.usage ?? []; this.again = (o.again ?? false) && !this.inr;
  }
}

/** An AI service had no room, or was silent for too long. Whoever asked can go on without it. */
export class TooBusy extends Plain {}
/** null = the service was too busy, and the work goes on without its answer. Every other mistake still counts. */
export const orBusy = <T>(work: Promise<T>): Promise<T | null> => work.catch((e) => { if (e instanceof TooBusy) return null; throw e; });

/** What the reel page shows when a job stopped, and after how many seconds the worker tries again by itself (null = it does not). */
export function explain(e: unknown): { text: string; retryIn: number | null } {
  if ((e as NodeJS.ErrnoException)?.code === "ENOSPC" || /no space left on device/i.test(String(e))) return { text: "The disk of the editing computer is full. Free some space, then press Retry.", retryIn: null };
  if (e instanceof Plain && e.inr) return { text: `The AI gave an answer that could not be used (it cost ₹${e.inr.toFixed(2)}). Press Retry to ask again. That costs about the same once more.`, retryIn: null };
  if (e instanceof Plain) return { text: e.message.split("\n")[0], retryIn: e.again ? 60 : null };
  // Something nobody expected, such as a crash while drawing. Paid answers are remembered, so a new try is free.
  return { text: "Something went wrong while making this reel. Press Retry. The details are in the window where the editor runs.", retryIn: 20 };
}

/** Measures how long each step takes. */
export function stopwatch<S extends string>(first: S) {
  const seconds = new Map<S, number>();
  let step = first, since = performance.now();
  const stop = () => { seconds.set(step, (seconds.get(step) ?? 0) + (performance.now() - since) / 1000); since = performance.now(); };
  return { to: (next: S) => { if (next !== step) { stop(); step = next; } }, all: () => { stop(); return Object.fromEntries([...seconds].map(([s, n]) => [s, Math.round(n)])) as Partial<Record<S, number>>; } };
}
export const listTimes = (times: Partial<Record<string, number>>) => Object.entries(times).map(([s, n]) => `${s} ${n} s`).join(", ");

/** One question to an AI service: who, what for, how long and at what cost. `paidNow` is false when a saved answer was used again. `inr` 0 with a `note`: nobody answered, and why. */
export type Cost = { service: string; what: string; inr: number; paidNow: boolean; seconds?: number; note?: string };
/** Whoever wants to follow a job: the worker for the web app. On the command line the printed lines are enough. `ready`: this file in the folder is finished and can be sent off. */
export type Listener = { step?: (step: Step, part: number) => void; paid?: (c: Cost) => void; ready?: (file: string) => void };
