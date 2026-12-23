import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { tokenCostUsd, tokenPrice } from "../../shared/prices.ts";
import type { Usage } from "./gemini.ts";
import { Plain, TooBusy } from "./plain.ts";

/** Seconds until Claude must have started to answer. When it refuses at once, it is asked a second time after `pause`. */
export const patience = { start: 20, pause: 2 };

/** Refuses a model whose price is unknown. */
export function claudeModel() { const m = process.env.CLAUDE_MODEL || "claude-sonnet-5-6"; tokenPrice(m); return m; }

/** A small JPEG picture with a few words in front of it, such as its time. */
export type Picture = { label: string; jpeg: Buffer };

class Silent extends Error {}
/** Waiting or asking somebody else can help. A wrong key or an empty account is something else. */
const noRoom = (e: unknown) => e instanceof Silent || (e instanceof Anthropic.APIError && (e.status === undefined || e.status === 408 || e.status === 429 || e.status >= 500));

/** The answer arrives in pieces, so a Claude that is silent is noticed quickly, and one that is working is left alone. */
async function answer(ask: Omit<Anthropic.MessageCreateParamsStreaming, "stream">, seconds: number) {
  const stop = new AbortController(), a = { text: "", stopReason: "", input: 0, output: 0, started: false, late: "" };
  const end = (why: string) => { a.late = why; stop.abort(); };
  const quiet = setTimeout(() => end(`did not start to answer within ${patience.start} s`), patience.start * 1000), longest = setTimeout(() => end(`was not finished after ${seconds} s`), seconds * 1000);
  try {
    // Its own second try would wait as long as the server asks for. That can be a minute.
    for await (const e of await new Anthropic({ maxRetries: 0 }).messages.create({ ...ask, stream: true }, { signal: stop.signal })) {
      if (e.type === "message_start") {
        clearTimeout(quiet); a.started = true;
        const u = e.message.usage; a.input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0); a.output = u.output_tokens;
      }
      if (e.type === "content_block_start" && e.content_block.type === "text") a.text = "";
      if (e.type === "content_block_delta" && e.delta.type === "text_delta") a.text += e.delta.text;
      if (e.type === "message_delta") { a.stopReason = e.delta.stop_reason ?? ""; a.output = e.usage.output_tokens; }
    }
    return { ...a, error: a.stopReason ? null : new Silent(a.late || "broke off in the middle of its answer") };
  } catch (e) { return { ...a, error: a.late ? new Silent(a.late) : e as Error }; }
  finally { clearTimeout(quiet); clearTimeout(longest); }
}

/**
 * One question to Claude, answered as JSON in the form of `schema`. It was paid for in any case, so a useless answer comes back
 * with its cost and its `problems`. `paid`: what was already paid in this question before. `seconds`: the longest time for the whole
 * answer. The captions of three minutes need about 13,000 tokens, so there is room for twice as many. Only what is really written costs money.
 */
export async function askClaude<T>(o: { what: string; schema: z.ZodType<T>; system: string; text: string; pictures?: Picture[]; seconds: number; paid?: Usage[] }): Promise<{ value: T | null; problems: string[]; text: string; usage: Usage }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Plain("No Claude key found. Put ANTHROPIC_API_KEY in .env.local.");
  const model = claudeModel(), began = performance.now();
  // Pictures come before the question, each with its label, as Anthropic advises (page "Vision", read on 2026-12-23).
  const pictures = (o.pictures ?? []).flatMap((p): Anthropic.ContentBlockParam[] => [{ type: "text", text: p.label }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: p.jpeg.toString("base64") } }]);
  // Only the form is sent along. The answer is read and checked here.
  const format = { type: "json_schema" as const, schema: zodOutputFormat(o.schema).schema };
  const ask = { model, max_tokens: 32000, system: o.system, output_config: { effort: "medium" as const, format }, messages: [{ role: "user" as const, content: [...pictures, { type: "text" as const, text: o.text }] }] };
  let r = await answer(ask, o.seconds);
  if (noRoom(r.error) && !r.started && !(r.error instanceof Silent)) { await new Promise((done) => setTimeout(done, patience.pause * 1000)); r = await answer(ask, o.seconds); }

  const usage: Usage = { service: model, what: o.what, inputTokens: r.input, outputTokens: r.output, costUsd: tokenCostUsd(model, r.input, r.output), seconds: Math.round((performance.now() - began) / 1000) };
  if (r.error) {
    const e = r.error, status = e instanceof Anthropic.APIError ? e.status ?? "no connection" : "no answer", busy = noRoom(e);
    if (!busy && !(e instanceof Anthropic.APIError)) throw e;
    // The number of written tokens only comes at the end, so what a broken answer really cost is a little higher.
    const asked = { ...usage, note: `${e instanceof Silent ? e.message : `is busy, error ${status}`} (${r.started ? "Anthropic bills what was written until then" : "not billed"})` };
    if (busy) throw new TooBusy(`Claude does not answer right now. Answers that were already paid for are remembered. Try again in a few minutes.\nClaude failed (${status}): ${e.message}`, { again: true, usage: [...(o.paid ?? []), asked] });
    const why = status === 401 || status === 403 ? "Claude did not accept the key. Check ANTHROPIC_API_KEY in .env.local." : /credit balance/i.test(e.message) ? "Your Claude credit is used up. Add credit in the Claude Console." : "Claude refused the question.";
    throw new Plain(`${why}\nClaude failed (${status}): ${e.message}`, { usage: o.paid });
  }
  const useless = (...problems: string[]) => ({ value: null, problems, text: r.text, usage });
  if (r.stopReason !== "end_turn") return useless(`The answer stopped early (${r.stopReason}).`);
  let json: unknown;
  try { json = JSON.parse(r.text); } catch { return useless("The answer was not JSON."); }
  const p = o.schema.safeParse(json);
  return p.success ? { value: p.data, problems: [], text: r.text, usage } : useless(...p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`));
}
