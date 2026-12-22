import type { NextConfig } from "next";
import path from "node:path";
import { vercelProblems } from "../shared/settings.ts";

// A forgotten or wrong setting stops the build in Vercel. Otherwise it would only show later, on the phone.
const problems = process.env.VERCEL ? vercelProblems(process.env) : [];
// Only the plain sentences go into the build log, without the long list of files.
if (problems.length) throw Object.assign(new Error(), { stack: `\n${problems.join("\n")}\n` });

const dev = process.env.NODE_ENV === "development";
/** The private bucket: videos and pictures come from there through links with a time limit, uploads go there. */
const files = `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
const rules = [
  "default-src 'self'", `connect-src 'self' ${files}${dev ? " ws:" : ""}`, `img-src 'self' data: blob: ${files}`, `media-src 'self' blob: ${files}`,
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  // The folder "shared" lies next to "web".
  turbopack: { root: path.join(import.meta.dirname, ".."), rules: { "*.css": { loaders: ["@tailwindcss/turbopack"] } } },
  outputFileTracingRoot: path.join(import.meta.dirname, ".."),
  poweredByHeader: false, devIndicators: false, agentRules: false, experimental: { agentUpgrade: false },
  logging: { incomingRequests: false, serverFunctions: false },
  headers: async () => [{ source: "/:path*", headers: [
    { key: "Content-Security-Policy", value: rules },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ] }],
};
export default config;
