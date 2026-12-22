// The private bucket, for the server only. The browser gets links that work for one file and a limited time.
import "server-only";
import { openStorage, type Storage } from "../../shared/storage.ts";

let opened: Storage | undefined;
export const storage = () => opened ??= openStorage();

const HOURS = 3_600_000;
/** For looking at a file. The link stays the same for 6 hours, so a phone does not load a video again each time the page is refreshed. */
export async function viewLink(key: string | null, download?: string): Promise<string | null> {
  if (!key) return null;
  const since = new Date(Math.floor(Date.now() / (6 * HOURS)) * 6 * HOURS);
  return storage().link(key, { since, seconds: 12 * 3600, download, query: { "response-cache-control": "private, max-age=21600" } });
}
