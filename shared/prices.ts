// Every price in one place. Checked 2026-12-22. Check the services' price pages before relying on them.
export const SARVAM_INR_PER_MINUTE = 0.49;
export const GST = 0.18;

/** Sarvam bills per second, rounded up in each request. */
export const sarvamCostInr = (seconds: number[]) =>
  seconds.reduce((n, s) => n + Math.ceil(s), 0) / 60 * SARVAM_INR_PER_MINUTE * (1 + GST);

type Price = { in: number; out: number };
/** US dollars per 1 million tokens. Gemini doubles on 1 January 2027. */
export function tokenPrice(model: string, at = new Date()): Price {
  if (model === "gemini-3.8-flash" || model === "gemini-3.6-flash") return at < new Date("2027-01-01T00:00:00Z") ? { in: 0.75, out: 3.75 } : { in: 1.5, out: 7.5 };
  if (model === "claude-sonnet-5-6") return { in: 2, out: 10 };
  if (model === "claude-haiku-5-5") return { in: 0.1, out: 0.5 };
  throw new Error(`No price known for ${model}. Add it to shared/prices.ts.`);
}
export const tokenCostUsd = (model: string, input: number, output: number, at?: Date) => {
  const p = tokenPrice(model, at);
  return (input * p.in + output * p.out) / 1e6;
};
/** Only for showing costs in rupees. Rate of 2026-12-21. */
export const INR_PER_USD = 92.4;
