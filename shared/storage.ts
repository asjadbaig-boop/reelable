// Files in the private Cloudflare R2 bucket. Used by the web app (server side only) and by the worker.
// The keys never leave the server: a browser only gets links that work for one file and a limited time.
import { AwsClient } from "aws4fetch";
import { R2_NAMES } from "./settings.ts";

/** Large files travel in parts of this size, so a lost connection repeats one part and not the whole file. R2 wants at least 5 MiB. */
export const PART_BYTES = 8 * 1024 * 1024;
export const partsOf = (bytes: number) => Math.max(1, Math.ceil(bytes / PART_BYTES));

export type StoredPart = { n: number; etag: string; bytes: number };
export type Storage = ReturnType<typeof openStorage>;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unescape = (s: string) => s.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
/** The text of every <name> in an answer. */
export const tags = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "g"))].map((m) => unescape(m[1]));
export const readParts = (xml: string): StoredPart[] => tags(xml, "Part").map((p) => ({ n: Number(tags(p, "PartNumber")[0]), etag: tags(p, "ETag")[0], bytes: Number(tags(p, "Size")[0]) }));

export class StorageError extends Error {
  status: number;
  constructor(what: string, status: number, detail = "") { super(`Cloudflare R2 failed at "${what}" (${status || "no connection"}) ${detail}`.trim()); this.status = status; }
}

export function openStorage(env: Record<string, string | undefined> = process.env) {
  for (const n of R2_NAMES) if (!env[n]) throw new Error(`${n} is missing in the settings.`);
  const base = `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET}`;
  const client = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY!, service: "s3", region: "auto", retries: 0 });
  const address = (key: string, query: Record<string, string> = {}) => {
    const url = new URL(`${base}/${key.split("/").map(encodeURIComponent).join("/")}`);
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    return url.toString();
  };

  /** One request. Tried again only when waiting can help: no connection, too many requests, trouble at Cloudflare. */
  async function ask(what: string, key: string, o: { method?: string; query?: Record<string, string>; body?: Blob | string; headers?: Record<string, string>; missing?: boolean } = {}): Promise<Response> {
    for (let attempt = 1; ; attempt++) {
      let status = 0, detail = "";
      try {
        const r = await client.fetch(address(key, o.query), { method: o.method ?? "GET", body: o.body, headers: o.headers });
        if (r.ok || (o.missing && r.status === 404)) return r;
        status = r.status; detail = tags(await r.text(), "Code")[0] ?? "";
      } catch (e) { detail = e instanceof Error ? (e.cause as Error | undefined)?.message ?? e.message : String(e); }
      if ((status && status !== 429 && status < 500) || attempt === 5) throw new StorageError(what, status, detail);
      await wait(400 * 3 ** (attempt - 1));
    }
  }

  const storage = {
    /** A link that works for one file, for a limited time. `download` gives it a file name to save as. `since`: when the time starts, usually now. */
    async link(key: string, o: { method?: "GET" | "PUT"; seconds?: number; since?: Date; download?: string; query?: Record<string, string> } = {}): Promise<string> {
      const query = { ...o.query, "X-Amz-Expires": String(o.seconds ?? 3600), ...(o.download && { "response-content-disposition": `attachment; filename="${o.download.replace(/[^\w.-]+/g, "-")}"` }) };
      return (await client.sign(address(key, query), { method: o.method ?? "GET", aws: { signQuery: true, ...(o.since && { datetime: o.since.toISOString().replace(/[:-]|\.\d{3}/g, "") }) } })).url;
    },
    /** Size of a file, or null when it is not there. */
    async size(key: string): Promise<number | null> {
      const r = await ask("look at a file", key, { method: "HEAD", missing: true });
      return r.status === 404 ? null : Number(r.headers.get("content-length"));
    },
    /** `from` is the first byte wanted, to go on after a lost connection. */
    read: (key: string, from = 0) => ask("read a file", key, { missing: true, headers: from ? { Range: `bytes=${from}-` } : {} }),
    async remove(key: string) { await ask("delete a file", key, { method: "DELETE", missing: true }); },
    async copy(from: string, to: string) {
      const r = await ask("copy a file", to, { method: "PUT", headers: { "x-amz-copy-source": `/${env.R2_BUCKET}/${from.split("/").map(encodeURIComponent).join("/")}` } });
      if ((await r.text()).includes("<Error>")) throw new StorageError("copy a file", r.status);
    },
    /** All files whose name starts with `prefix`. */
    async list(prefix: string): Promise<string[]> {
      const keys: string[] = [];
      for (let next = ""; ;) {
        const xml = await (await ask("list files", "", { query: { "list-type": "2", prefix, ...(next && { "continuation-token": next }) } })).text();
        keys.push(...tags(xml, "Key")); next = tags(xml, "NextContinuationToken")[0] ?? "";
        if (!next) return keys;
      }
    },

    async startParts(key: string, type: string): Promise<string> {
      const id = tags(await (await ask("start an upload", key, { method: "POST", query: { uploads: "" }, headers: { "Content-Type": type } })).text(), "UploadId")[0];
      if (!id) throw new StorageError("start an upload", 0, "no upload number");
      return id;
    },
    partLink: (key: string, uploadId: string, n: number, seconds: number) => storage.link(key, { method: "PUT", seconds, query: { partNumber: String(n), uploadId } }),
    parts: async (key: string, uploadId: string) => readParts(await (await ask("check an upload", key, { query: { uploadId } })).text()),
    async finishParts(key: string, uploadId: string, parts: StoredPart[]) {
      const body = `<CompleteMultipartUpload>${parts.map((p) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
      // This answer can be "200 OK" and still hold an error.
      const xml = await (await ask("finish an upload", key, { method: "POST", query: { uploadId }, body })).text();
      if (xml.includes("<Error>")) throw new StorageError("finish an upload", 200, tags(xml, "Code")[0]);
    },
    async cancelParts(key: string, uploadId: string) { await ask("stop an upload", key, { method: "DELETE", query: { uploadId }, missing: true }); },

    /** Upload from the worker. Large files go in parts, three at a time. With `turn` it is not urgent: one part at a time, and each one waits for its turn. */
    async put(key: string, file: Blob, type: string, progress: (bytes: number) => void = () => {}, turn?: () => Promise<unknown>) {
      await turn?.();
      if (file.size <= PART_BYTES) { await ask("upload a file", key, { method: "PUT", body: file, headers: { "Content-Type": type } }); progress(file.size); return; }
      const uploadId = await storage.startParts(key, type), all = Array.from({ length: partsOf(file.size) }, (_, i) => i + 1), done: StoredPart[] = [];
      const lane = async () => {
        for (let n = all.shift(); n; n = all.shift()) {
          await turn?.();
          const part = file.slice((n - 1) * PART_BYTES, n * PART_BYTES);
          const r = await ask("upload a part", key, { method: "PUT", query: { partNumber: String(n), uploadId }, body: part });
          done.push({ n, etag: r.headers.get("etag")!, bytes: part.size }); progress(part.size);
        }
      };
      try {
        await Promise.all(turn ? [lane()] : [lane(), lane(), lane()]);
        await storage.finishParts(key, uploadId, done.sort((a, b) => a.n - b.n));
      } catch (e) { await storage.cancelParts(key, uploadId).catch(() => {}); throw e; }
    },
  };
  return storage;
}
