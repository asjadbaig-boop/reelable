import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { INR_PER_USD, tokenCostUsd, tokenPrice } from "../../shared/prices.ts";
import { Plain, TooBusy } from "./plain.ts";

export type Part =
  | { type: "text"; text: string }
  | { type: "image" | "video"; data: string; mime_type: string; resolution?: "low" | "medium" | "high"; processing?: object };
/** One question that was asked: who answered, how long it took and what it cost. `note`: why there was no answer. */
export type Usage = { service: string; what: string; inputTokens: number; outputTokens: number; costUsd: number; seconds?: number; note?: string };

/** Seconds. A model that has started to answer may be silent for this long, and take this long for everything. */
export const patience = { silence: 15, longest: 90 };
/** After this time the backup is asked, when the main model is silent. The backup gets the rest. */
const FIRST = 0.6;
const REST_MS = 15 * 60_000;
/** Models that were busy, and when. They are left alone for 15 minutes, because somebody else can look at the video. */
export const busyAt = new Map<string, number>();

/** This model gave no answer, but another one may. Everything else that goes wrong stops the work. */
class NoAnswer extends Error {}

/** Reads the settings. Called before anything is paid for, so a typing mistake costs nothing. `seconds`: until Google must have started to answer, for both models together. */
export function geminiSettings() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Plain("No Gemini key found. Put GEMINI_API_KEY in .env.local.");
  const seconds = Number(process.env.GEMINI_TIMEOUT_SECONDS || 25);
  if (!(seconds > 0 && seconds <= 60)) throw new Plain("GEMINI_TIMEOUT_SECONDS must be a number of seconds up to 60, such as 25.");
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
async function askModel(model: string, what: string, question: object, key: string, seconds: number) {
  const stop = new AbortController(), base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
  let started = false;
  const give = (why: string, cause = "") => new NoAnswer(`${why} (${started ? "Google may bill the part that had arrived" : "not billed"})`, { cause: cause.replaceAll(key, "[key]").replace(/\s+/g, " ").slice(0, 400) });
  let quiet = setTimeout(() => stop.abort(give(`did not start to answer within ${Math.round(seconds * 10) / 10} s`)), seconds * 1000);
  const heard = () => { started = true; clearTimeout(quiet); quiet = setTimeout(() => stop.abort(give(`went silent for ${patience.silence} s in the middle of its answer`)), patience.silence * 1000); };
  const longest = setTimeout(() => stop.abort(give(`was not finished after ${patience.longest} s`)), patience.longest * 1000);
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
      if (e.event_type?.startsWith("step.")) heard();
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
 *  When the main model is busy or silent, the backup is asked once. No model is asked twice, and both together get only a short
 *  time to start. After that it is a `TooBusy`, which knows who was asked. `memory`: a file that remembers who was busy, because
 *  every reel is made by a program of its own. */
export async function askGemini<T>(o: {
  what: string; parts: Part[]; schema: z.ZodType<T>; thinking?: "low" | "medium" | "high"; memory?: string;
}): Promise<{ value: T; usage: Usage }> {
  const { key, seconds, models } = geminiSettings();
  const { $schema: _, ...schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  // The summaries are not used. They arrive while the model is still thinking, which shows that it is working, and cost nothing extra.
  const question = { store: false, stream: true, input: o.parts, generation_config: { thinking_level: o.thinking ?? "medium", thinking_summaries: "auto" },
    response_format: { type: "text", mime_type: "application/json", schema } };
  if (o.memory) for (const [m, at] of Object.entries(await readFile(o.memory, "utf8").then(JSON.parse, () => ({})))) busyAt.set(m, Math.max(Number(at) || 0, busyAt.get(m) ?? 0));
  const tries: Usage[] = [], reasons: string[] = [];
  const failed = (service: string, note: string, cause: unknown = "", took = 0) => { tries.push({ service, what: o.what, inputTokens: 0, outputTokens: 0, costUsd: 0, seconds: took, note }); reasons.push(`${service} ${note}${cause ? `: ${cause}` : ""}`); };
  const queue = models.filter((m) => Date.now() - (busyAt.get(m) ?? 0) > REST_MS);
  for (const m of models) if (!queue.includes(m)) failed(m, "was busy a few minutes ago, so it was not asked again");
  const until = performance.now() + seconds * 1000;
  for (const [i, model] of queue.entries()) {
    const began = performance.now(), left = (until - began) / 1000, took = () => Math.round((performance.now() - began) / 1000);
    let a: Awaited<ReturnType<typeof askModel>>;
    try { a = await askModel(model, o.what, question, key, Math.max(0.1, i < queue.length - 1 ? left * FIRST : left)); }
    catch (e) {
      if (!(e instanceof NoAnswer)) throw e;
      busyAt.set(model, Date.now());
      if (o.memory) await writeFile(o.memory, JSON.stringify(Object.fromEntries(busyAt))).catch(() => {});
      failed(model, e.message, e.cause, took());
      continue;
    }
    const inputTokens = (a.usage.total_input_tokens ?? 0) + (a.usage.total_tool_use_tokens ?? 0);
    const outputTokens = (a.usage.total_output_tokens ?? 0) + (a.usage.total_thought_tokens ?? 0);
    const usage: Usage = { service: model, what: o.what, inputTokens, outputTokens, costUsd: tokenCostUsd(model, inputTokens, outputTokens), seconds: took(),
      ...(tries.length && { note: tries.map((t) => `${t.service} ${t.note}.`).join(" ") }) };
    const unusable = (why: string) => new Plain(`Gemini's answer for "${o.what}" ${why}. ${model} cost Rs ${(usage.costUsd * INR_PER_USD).toFixed(2)} for it.`, { usage: [usage] });
    let json: unknown;
    try { json = JSON.parse(a.text); } catch { throw unusable(`was not complete (${a.status})`); }
    const parsed = o.schema.safeParse(json);
    if (!parsed.success) throw unusable(`had the wrong form: ${z.prettifyError(parsed.error)}`);
    return { value: parsed.data, usage };
  }
  throw new TooBusy(`Google's Gemini is too busy right now.\nGemini could not answer "${o.what}":\n- ${reasons.join("\n- ")}`, { usage: tries });
}
