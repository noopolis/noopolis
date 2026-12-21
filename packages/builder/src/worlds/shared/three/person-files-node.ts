// The character files in Node (tests, the CLI): read from characters/ beside this file when first asked for.
// Browsers resolve #person-characters to person-files-browser.ts.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

/** The file a character id names: "almagro/mara" is characters/almagro-mara.glb. */
export const characterPath = (id: string): string => "./characters/" + id.replaceAll("/", "-") + ".glb";

/** Whether the build carries a character. */
export const hasCharacterFile = (id: string): boolean => existsSync(new URL(characterPath(id), import.meta.url));

/** The bytes of a character file by its id. */
export const loadCharacterFile = async (id: string): Promise<Uint8Array | undefined> =>
  new Uint8Array(await readFile(new URL(characterPath(id), import.meta.url)));
