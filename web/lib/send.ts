// Sends the numbered parts of one file, a few at a time. No browser objects in here, so it can be tested on its own.

/** The other side said no. Trying the same again would not help. */
export class Refused extends Error {}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type Options = {
  /** How many parts travel at the same time, and how often each one is tried. */
  lanes?: number; tries?: number;
  /** Waits until the phone has a connection and the page is open. */
  ready?: () => Promise<void>;
  pause?: (ms: number) => Promise<void>; signal?: AbortSignal;
  /** Bytes on their way or arrived, over all parts of this call. */
  moved?: (bytes: number) => void;
};

/** `put` sends one part. Ends with the first error that trying again could not solve, after the other parts have come to rest. */
export async function sendParts(parts: number[], put: (n: number, moved: (bytes: number) => void) => Promise<void>, o: Options = {}) {
  const { lanes = 3, tries = 5, ready = async () => {}, pause = sleep, signal, moved = () => {} } = o;
  const left = [...parts], bytes = new Map<number, number>();
  const note = (n: number, b: number) => { bytes.set(n, b); moved([...bytes.values()].reduce((sum, x) => sum + x, 0)); };
  let broken: { by: unknown } | null = null;
  const one = async (n: number) => {
    for (let attempt = 1; !broken; attempt++) {
      try {
        await ready(); signal?.throwIfAborted();
        return await put(n, (b) => note(n, b));
      } catch (e) {
        note(n, 0);
        if (signal?.aborted || e instanceof Refused || attempt >= tries) { broken ??= { by: signal?.aborted ? signal.reason : e }; return; }
        await pause(Math.min(15_000, 1000 * 2 ** (attempt - 1)));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(lanes, left.length) }, async () => { for (let n = left.shift(); n !== undefined && !broken; n = left.shift()) await one(n); }));
  if (broken) throw (broken as { by: unknown }).by;
}
