// Authored PBR venue GLB files in Node (tests, CLI): read lazily from venues/ beside this file.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";

export const venueModelPath = (name: string): string => `./venues/${name}.glb`;

export const hasVenueModel = (name: string): boolean => existsSync(new URL(venueModelPath(name), import.meta.url));

export async function loadVenueModel(name: string): Promise<Uint8Array | undefined> {
  const url = new URL(venueModelPath(name), import.meta.url);
  if (!existsSync(url)) return undefined;
  return new Uint8Array(await readFile(url));
}
