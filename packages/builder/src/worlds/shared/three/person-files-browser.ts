// The character files in the browser (#person-characters): each character (characters/*.glb, packed by
// scripts/pack-person-glb.mjs) is an asset of its own that the build hashes and serves beside the page, fetched only
// when a person wearing it first comes close. No bytes ride in any script chunk, so a world without characters pays
// nothing. The offline file has no files beside it: there no character loads and the people keep their own looks.
// Node resolves #person-characters to person-files-node.ts.
let files: Record<string, string> | undefined;
const table = (): Record<string, string> =>
  files ??= import.meta.glob<string>("./characters/*.glb", { query: "?url", import: "default", eager: true });

/** The file a character id names: "almagro/mara" is characters/almagro-mara.glb. */
export const characterPath = (id: string): string => "./characters/" + id.replaceAll("/", "-") + ".glb";

/** Whether the build carries a character. */
export const hasCharacterFile = (id: string): boolean => characterPath(id) in table();

/** The bytes of a character file by its id, or undefined where the page has no files beside it (the offline file). */
export async function loadCharacterFile(id: string): Promise<Uint8Array | undefined> {
  const url = table()[characterPath(id)];
  if (!url) throw new Error("No character " + id + ".");
  if (new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Character " + id + " did not load: " + response.status);
  return new Uint8Array(await response.arrayBuffer());
}
