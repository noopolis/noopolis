// Reads the registry folder (packages/registry, or the installed @noopolis/registry): every
// <kinds>/<slug>/entry.json and the project.json files of authored worlds. Node only.
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { FORMAT } from "../project/model-schema.ts";
import { societySchema, type Society } from "../project/schema.ts";
import {
  REGISTRY_FORMAT, entryFolder, entryRef, kindFolders, parseRegistryIndex, registryEntrySchema, registryKinds,
  type RegistryEntry, type RegistryIndex,
} from "../registry/entries.ts";

const designSchema = z.looseObject({ format: z.literal(FORMAT), society: societySchema });

async function readJson(file: string): Promise<unknown> {
  const text = await fs.readFile(file, "utf8");
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw Error(file + ": " + (error instanceof Error ? error.message : String(error)), { cause: error });
  }
}

const kindRank = (entry: RegistryEntry): number => registryKinds.indexOf(entry.kind);
export const compareEntries = (a: RegistryEntry, b: RegistryEntry): number =>
  kindRank(a) - kindRank(b) || a.order - b.order || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);

/** Every entry manifest under root, checked against its kind's schema, in Library order. */
export async function readRegistryEntries(root: string): Promise<RegistryEntry[]> {
  const entries: RegistryEntry[] = [];
  for (const kind of registryKinds) {
    const folder = path.join(root, kindFolders[kind]);
    const slugs = await fs.readdir(folder, { withFileTypes: true }).catch(() => []);
    for (const dirent of slugs) {
      if (!dirent.isDirectory()) throw Error(path.join(kindFolders[kind], dirent.name) + " is not an entry folder.");
      const file = path.join(folder, dirent.name, "entry.json");
      const parsed = registryEntrySchema.safeParse(await readJson(file));
      if (!parsed.success) throw Error(file + ": " + z.prettifyError(parsed.error));
      const entry = parsed.data;
      if (entry.kind !== kind || entry.slug !== dirent.name)
        throw Error(file + " must declare kind " + kind + " and slug " + dirent.name + ".");
      entries.push(entry);
    }
  }
  return entries.sort(compareEntries);
}

/** The registry.json index for these entries; parseRegistryIndex checks every reference. */
export function registryIndex(entries: RegistryEntry[]): RegistryIndex {
  return parseRegistryIndex({ format: REGISTRY_FORMAT, entries });
}

/** The authored project of an entry whose world (or team) is a project.json, keyed by kind/slug. */
export async function readRegistryProjects(root: string, entries: RegistryEntry[]): Promise<Record<string, Society>> {
  const projects: Record<string, Society> = {};
  for (const entry of entries) {
    const world = entry.kind === "skin" ? undefined : entry.world;
    if (!world || !("file" in world)) continue;
    const file = path.join(root, entryFolder(entry), world.file);
    const parsed = designSchema.safeParse(await readJson(file));
    if (!parsed.success) throw Error(file + ": " + z.prettifyError(parsed.error));
    projects[entryRef(entry)] = parsed.data.society;
  }
  return projects;
}
