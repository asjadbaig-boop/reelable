import { hash, once } from "./cache.ts";
import type { Range } from "./ranges.ts";
import { ASK, ASK_ENGLISH, mockTranscript, speechModel, transcribe, translate, type Transcript } from "./sarvam.ts";

// Asked once and remembered, so running the same clip again costs nothing.
const nameOf = (what: string, audio: Float32Array, chunks: Range[], ask: object) => hash(what, new Uint8Array(audio.buffer, audio.byteOffset, audio.byteLength), JSON.stringify([speechModel(), ask, chunks]));

/** The spoken words with their times. */
export async function listenOnce(audio: Float32Array, chunks: Range[], cacheDir: string, speech: Range[] = chunks): Promise<Transcript & { fromCache: boolean }> {
  if (process.env.MOCK_AI === "true") return { ...mockTranscript(speech), fromCache: false };
  const { value, fromCache } = await once(cacheDir, nameOf("words-1", audio, chunks, ASK), () => transcribe(audio, chunks));
  return { ...value, fromCache };
}
/** The second hearing. */
export async function translateOnce(audio: Float32Array, chunks: Range[], cacheDir: string) {
  const { value, fromCache } = await once(cacheDir, nameOf("translate-1", audio, chunks, ASK_ENGLISH), () => translate(audio, chunks));
  return { ...value, fromCache };
}
