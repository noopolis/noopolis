// The baked Amsterdam map in the browser: a lazy chunk, fetched the first time an Amsterdam world is laid out,
// so the shell and every other world never wait on it.
import type { AmsterdamMapFile } from "./amsterdam-map-format.ts";

let loaded: AmsterdamMapFile | undefined;
let pending: Promise<AmsterdamMapFile> | null = null;

export const amsterdamMapFile = (): AmsterdamMapFile | undefined => loaded;
export function loadAmsterdamMapFile(): Promise<AmsterdamMapFile> {
  pending ??= import("./amsterdam-map-node.ts").then((node) => node.loadAmsterdamMapFile()).then((map) => (loaded = map), (error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}
