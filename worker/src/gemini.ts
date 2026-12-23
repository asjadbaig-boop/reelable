import { z } from "zod";
import { INR_PER_USD, tokenCostUsd, tokenPrice } from "../../shared/prices.ts";
import { Plain } from "./plain.ts";

export type Part =
  | { type: "text"; text: string }
  | { type: "image" | "video"; data: string; mime_type: string; resolution?: "low" | "medium" | "high"; processing?: object };
/** `seconds` and `note` (why another model was asked first) are missing in answers saved before 2026-12-22. */
export type Usage = { service: string; what: string; inputTokens: number; outputTokens: number; costUsd: number; seconds?: number; note?: string };

/** Nobody is left to ask after the backup, so it may be silent for longer. On a busy day it needed 58 s to start. */
const BACKUP_SILENCE = 180;
/** The longest time for one answer, even when it keeps arriving. */
const LONGEST = 300;
const REST_MS = 10 * 60_000;
/** Models that were busy, and when. They are left alone for 10 minutes. */
export const busyAt = new Map<string, number>();

/** No model of Google had room for the question. */
export class TooBusy extends Plain {}

/** This model gave no answer, but another one may. Everything else that goes wrong stops the work. */
class NoAnswer extends Error { billed = false; }

/** Reads the settings. Called before anything is paid for, so a typing mistake costs nothing. */
export function geminiSettings() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Plain("No Gemini key found. Put GEMINI_API_KEY in .env.local.");
  const seconds = Number(process.env.GEMINI_TIMEOUT_SECONDS || 20);
  if (!(seconds > 0 && seconds <= LONGEST)) throw new Plain(`GEMINI_TIMEOUT_SECONDS must be a number of seconds up to ${LONGEST}, such as 20.`);
  const models = [...new Set([process.env.GEMINI_MODEL || "gemini-3.8-flash", process.env.GEMINI_BACKUP_MODEL || "gemini-3.6-flash"])];
  for (const m of models) tokenPrice(m); // Refuses a model whose price is unknown.
  return { key, seconds, models };
}

/** The events of an answer that arrives in pieces. */
async function* eventsOf(body: AsyncIterable<Uint8Array>): AsyncGenerator<any> {
  const letters = new TextDecoder();
  let rest = "";
  for await (const piece of body) {
    const lines = (rest + letters.decode(piece, { stream: true })).split("\n");
    rest = lines.pop()!;
    for (const l of lines) if (l.startsWith("data:") && l.slice(5).trim() !== "[DONE]") yield JSON.parse(l.slice(5));
  }
}

/** One question to one model. Google does not bill a request that is refused, or stopped before its first piece. */
async function askModel(model: string, what: string, question: object, key: string, silence: number) {
  const stop = new AbortController(), base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
  let started = false;
  const give = (why: string, cause = "") => Object.assign(new NoAnswer(`${why} (${started ? "Google may bill the part that had arrived" : "not billed"})`, { cause: cause.replaceAll(key, "[key]").replace(/\s+/g, " ").slice(0, 400) }), { billed: started });
  const quiet = setTimeout(() => stop.abort(give(started ? `went silent for ${silence} s in the middle of its answer` : `did not start to answer within ${silence} s`)), silence * 1000);
  const longest = setTimeout(() => stop.abort(give(`was not finished after ${LONGEST} s`)), LONGEST * 1000);
  try {
    const r = await fetch(`${base}/interactions`, { method: "POST", signal: stop.signal, body: JSON.stringify({ model, ...question }),
      headers: { "x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": "2026-05-20" } });
    if (!r.ok) {
      const refused = give(`is busy, error ${r.status}`, await r.text());
      if (r.status === 408 || r.status === 429 || r.status >= 500) throw refused;
      throw new Plain(`${r.status === 401 || r.status === 403 ? "Google did not accept the Gemini key. Check GEMINI_API_KEY in .env.local." : "Google's Gemini refused the question."}\nGemini failed at "${what}" (${model}, ${r.status}): ${refused.cause}`);
    }
    let text = "", end: any;
    for await (const e of eventsOf(r.body!)) {
      // In Google's queue only "keep-alive" lines arrive. A step shows that the model is working.
      if (e.event_type?.startsWith("step.")) { started = true; quiet.refresh(); }
      if (e.event_type === "step.delta" && e.delta?.type === "text") text += e.delta.text;
      if (e.event_type === "interaction.completed") end = e.interaction;
      if (e.event_type === "error") throw give(`stopped with error ${e.error?.code ?? "unknown"}`, e.error?.message);
    }
    if (!end || end.status === "failed") throw give("broke off in the middle of its answer");
    return { text, status: end.status, usage: end.usage ?? {} };
  } catch (e) {
    // fetch reports a lost connection as a TypeError.
    if (e instanceof TypeError) throw give("lost the connection", e.cause instanceof Error ? e.cause.message : e.message);
    throw e;
  } finally { clearTimeout(quiet); clearTimeout(longest); }
}

/** One question to Gemini, answered as JSON that matches `schema`. Google is asked not to store it.
 *  When the main model is busy or silent, the backup is asked once. No model is asked twice. */
export async function askGemini<T>(o: {
  what: string; parts: Part[]; schema: z.ZodType<T>; thinking?: "low" | "medium" | "high";
}): Promise<{ value: T; usage: Usage }> {
  const { key, seconds, models } = geminiSettings();
  const { $schema: _, ...schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  // The summaries are not used. They arrive while the model is still thinking, which shows that it is working, and cost nothing extra.
  const question = { store: false, stream: true, input: o.parts, generation_config: { thinking_level: o.thinking ?? "medium", thinking_summaries: "auto" },
    response_format: { type: "text", mime_type: "application/json", schema } };
  const rested = models.filter((m) => Date.now() - (busyAt.get(m) ?? 0) > REST_MS), queue = rested.length ? rested : models;
  const failed = models.filter((m) => !queue.includes(m)).map((m) => `${m} was busy a moment ago, so it was not asked.`), reasons: string[] = [];
  let billed = false;
  for (const f of failed) console.log(`    ${f}`);
  for (const [i, model] of queue.entries()) {
    const next = queue[i + 1], began = performance.now();
    let a: Awaited<ReturnType<typeof askModel>>;
    try { a = await askModel(model, o.what, question, key, next ? seconds : Math.max(seconds, BACKUP_SILENCE)); }
    catch (e) {
      if (!(e instanceof NoAnswer)) throw e;
      busyAt.set(model, Date.now()); billed ||= e.billed;
      failed.push(`${model} ${e.message}.`); reasons.push(`${model} ${e.message}${e.cause ? `: ${e.cause}` : ""}`);
      if (next) console.log(`    ${failed.at(-1)} Asking ${next} instead.`);
      continue;
    }
    const inputTokens = (a.usage.total_input_tokens ?? 0) + (a.usage.total_tool_use_tokens ?? 0);
    const outputTokens = (a.usage.total_output_tokens ?? 0) + (a.usage.total_thought_tokens ?? 0);
    const usage: Usage = { service: model, what: o.what, inputTokens, outputTokens, costUsd: tokenCostUsd(model, inputTokens, outputTokens),
      seconds: Math.round((performance.now() - began) / 1000), ...(failed.length && { note: failed.join(" ") }) };
    const unusable = (why: string) => new Plain(`Gemini's answer for "${o.what}" ${why}. ${model} cost Rs ${(usage.costUsd * INR_PER_USD).toFixed(2)} for it.`, { usage: [usage] });
    let json: unknown;
    try { json = JSON.parse(a.text); } catch { throw unusable(`was not complete (${a.status})`); }
    const parsed = o.schema.safeParse(json);
    if (!parsed.success) throw unusable(`had the wrong form: ${z.prettifyError(parsed.error)}`);
    return { value: parsed.data, usage };
  }
  throw new TooBusy(`Google's Gemini is too busy right now. Answers that were already paid for are remembered. Try again in a few minutes.\nGemini could not answer "${o.what}":\n- ${reasons.join("\n- ")}`, { again: !billed });
}
