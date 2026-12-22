// Every price in one place. Checked 2026-12-22. Check the services' price pages before relying on them.
export const SARVAM_INR_PER_MINUTE = 0.49;
export const GST = 0.18;

/** Sarvam bills per second, rounded up in each request. */
export const sarvamCostInr = (seconds: number[]) =>
  seconds.reduce((n, s) => n + Math.ceil(s), 0) / 60 * SARVAM_INR_PER_MINUTE * (1 + GST);
