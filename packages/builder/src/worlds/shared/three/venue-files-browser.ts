// Authored PBR venue and entrance GLB files in the browser (#venue-models): each .glb beside this file
// is hashed and served lazily by Vite (?url), fetched only when a city with an authored venue (doral) opens.
// Zero bytes ride in any script chunk, so every other city pays nothing. Node resolves to venue-files-node.ts.
let files: Record<string, string> | undefined;
const table = (): Record<string, string> =>
  files ??= import.meta.glob<string>("./venues/*.glb", { query: "?url", import: "default", eager: true });

export const venueModelPath = (name: string): string => `./venues/${name}.glb`;

export const hasVenueModel = (name: string): boolean => venueModelPath(name) in table();

export async function loadVenueModel(name: string): Promise<Uint8Array | undefined> {
  const url = table()[venueModelPath(name)];
  if (!url) return undefined;
  if (new URL(url, globalThis.location?.href).protocol === "file:") return undefined;
  const response = await fetch(url);
  if (!response.ok) return undefined;
  return new Uint8Array(await response.arrayBuffer());
}
