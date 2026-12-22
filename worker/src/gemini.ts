import { z } from "zod";
import { tokenCostUsd } from "../../shared/prices.ts";

export type Part =
  | { type: "text"; text: string }
  | { type: "audio" | "image" | "video"; data: string; mime_type: string; resolution?: "low" | "medium" | "high"; processing?: object };
export type Usage = { service: string; what: string; inputTokens: number; outputTokens: number; costUsd: number };

/** One question to Gemini, answered as JSON that matches `schema`. Google is asked not to store it. */
export async function askGemini<T>(o: {
  what: string; parts: Part[]; schema: z.ZodType<T>; thinking?: "low" | "medium" | "high";
}): Promise<{ value: T; usage: Usage }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("No Gemini key found. Put GEMINI_API_KEY in .env.local.");
  // The second model is asked only when the first is overloaded. Refused calls are not billed.
  const models = [process.env.GEMINI_MODEL || "gemini-3.8-flash", process.env.GEMINI_BACKUP_MODEL || "gemini-3.6-flash"];
  const { $schema: _, ...schema } = z.toJSONSchema(o.schema) as Record<string, unknown>;
  const body = (model: string) => JSON.stringify({ model, store: false, input: o.parts,
    generation_config: { thinking_level: o.thinking ?? "medium" },
    response_format: { type: "text", mime_type: "application/json", schema } });
  const base = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta";
  for (const [i, model] of models.entries()) {
    const r = await fetch(`${base}/interactions`, { method: "POST", body: body(model), signal: AbortSignal.timeout(180_000),
      headers: { "x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": "2026-05-20" } });
    if (!r.ok) {
      const detail = (await r.text()).replaceAll(key, "[key]").slice(0, 400);
      if ((r.status === 429 || r.status >= 500) && i === 0) { console.log(`${model} is busy, asking ${models[1]} instead.`); continue; }
      throw new Error(`Gemini failed at "${o.what}" (${r.status}): ${detail}`);
    }
    const j: any = await r.json();
    const text = (j.steps ?? []).filter((s: any) => s.type === "model_output")
      .flatMap((s: any) => s.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
    const u = j.usage ?? {}, inputTokens = (u.total_input_tokens ?? 0) + (u.total_tool_use_tokens ?? 0);
    const outputTokens = (u.total_output_tokens ?? 0) + (u.total_thought_tokens ?? 0);
    const usage = { service: model, what: o.what, inputTokens, outputTokens, costUsd: tokenCostUsd(model, inputTokens, outputTokens) };
    let json: unknown;
    try { json = JSON.parse(text); } catch { throw new Error(`Gemini's answer for "${o.what}" was not complete (${j.status}).`); }
    const parsed = o.schema.safeParse(json);
    if (!parsed.success) throw new Error(`Gemini's answer for "${o.what}" had the wrong form: ${z.prettifyError(parsed.error)}`);
    return { value: parsed.data, usage };
  }
  throw new Error("Gemini is not available.");
}
