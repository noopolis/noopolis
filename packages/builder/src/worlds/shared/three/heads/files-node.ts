// The head files in Node (tests). Browsers resolve #real-heads to files-browser.ts.
import { readFile } from "node:fs/promises";

/** The bytes of a head file. */
export const loadHeadFile = async (name: string, signal?: AbortSignal): Promise<Uint8Array | undefined> =>
  new Uint8Array(await readFile(new URL(`./files/${name}.bin`, import.meta.url), signal ? { signal } : {}));
