// The carved stones of the Colosseum in Node (tests). Browsers resolve #colosseum-stones to stone-files-browser.ts.
import { readFile } from "node:fs/promises";

export const loadColosseumStones = async (): Promise<Uint8Array | undefined> => new Uint8Array(await readFile(new URL("./stones/colosseum.bin", import.meta.url)));
