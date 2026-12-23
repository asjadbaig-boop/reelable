import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { tokenCostUsd } from "../../shared/prices.ts";
import type { Usage } from "./gemini.ts";
import { Plain } from "./plain.ts";

/** Why Claude gave no answer, in plain words. Refused and unanswered questions are not billed. */
function noAnswer(e: unknown, usage: Usage[]): unknown {
  if (!(e instanceof Anthropic.APIError)) return e;
  const busy = e.status === undefined || e.status === 408 || e.status === 429 || e.status >= 500;
  const why = e.status === 401 || e.status === 403 ? "Claude did not accept the key. Check ANTHROPIC_API_KEY in .env.local." : /credit balance/i.test(e.message) ? "Your Claude credit is used up. Add credit in the Claude Console."
    : busy ? "Claude does not answer right now. Answers that were already paid for are remembered. Try again in a few minutes." : "Claude refused the question.";
  return new Plain(`${why}\nClaude failed (${e.status ?? "no connection"}): ${e.message}`, { again: busy, usage });
}

/**
 * One question to Claude, answered as JSON in the form of `schema`. It was paid for in any case, so a useless answer comes back
 * with its cost and its `problems`. `paid`: what was already paid in this question before. The captions of three minutes need about
 * 13,000 tokens, so there is room for twice as many. Only what is really written costs money.
 */
export async function askClaude<T>(o: { what: string; schema: z.ZodType<T>; system: string; text: string; paid?: Usage[] }): Promise<{ value: T | null; problems: string[]; text: string; usage: Usage }> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Plain("No Claude key found. Put ANTHROPIC_API_KEY in .env.local.");
  const model = process.env.CLAUDE_MODEL || "claude-sonnet-5-6", began = performance.now();
  const r = await new Anthropic({ maxRetries: 1, timeout: 300_000 }).messages.create({ model, max_tokens: 32000, system: o.system,
    output_config: { effort: "medium", format: zodOutputFormat(o.schema) }, messages: [{ role: "user", content: o.text }] }).catch((e) => { throw noAnswer(e, o.paid ?? []); });
  const u = r.usage, inputTokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  const usage: Usage = { service: model, what: o.what, inputTokens, outputTokens: u.output_tokens, costUsd: tokenCostUsd(model, inputTokens, u.output_tokens), seconds: Math.round((performance.now() - began) / 1000) };
  const text = r.content.findLast((b) => b.type === "text")?.text ?? "", useless = (...problems: string[]) => ({ value: null, problems, text, usage });
  if (r.stop_reason !== "end_turn") return useless(`The answer stopped early (${r.stop_reason}).`);
  let json: unknown;
  try { json = JSON.parse(text); } catch { return useless("The answer was not JSON."); }
  const p = o.schema.safeParse(json);
  return p.success ? { value: p.data, problems: [], text, usage } : useless(...p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`));
}
