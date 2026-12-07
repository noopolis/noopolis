// Create a project folder from a Noopolis registry package.
import { createRequire } from "node:module";
import { promises as fs } from "node:fs";
import path from "node:path";
import {
  FORMAT, compileProject, entryRef, kindAliases, legacySocietySlugs, parseRegistryIndex, registryKinds, stripWorldSidecars, uid, validateSociety, reidProject,
  type ProjectFiles, type RegistryEntry, type RegistryIndex, type Society,
} from "@noopolis/model";
import { BoundaryError, cleanRelative } from "@noopolis/model/folder";
import { liveSessionFiles } from "@noopolis/builder/live";

// Every kind but a behavior preset, population preset or a layout makes a project; those only configure a world.
// A world preset (blueprint) makes its skin's preview project with the preset applied.
export const projectKinds: readonly string[] = registryKinds.filter((kind) => kind !== "behavior" && kind !== "layout" && kind !== "population");
// Package names from when every preset was its own npm package.
const oldPrefixes: Record<string, string> = { society: "society", organization: "org", team: "team", skin: "skin" };

export async function registryIndex(): Promise<RegistryIndex> {
  const file = createRequire(import.meta.url).resolve("@noopolis/registry/registry.json");
  return parseRegistryIndex(JSON.parse(await fs.readFile(file, "utf8")) as unknown);
}

export function findEntry(index: RegistryIndex, kindName: string, name: string): RegistryEntry {
  const kind = kindAliases[kindName] ?? kindName;
  if (!projectKinds.includes(kind)) throw new BoundaryError(`Choose a kind: ${projectKinds.join(", ")}.`);
  // Society presets remade as real places keep answering to their old slugs.
  const current = (slug: string): string => (kind === "society" ? legacySocietySlugs[slug] ?? slug : slug);
  const named = (e: RegistryEntry, as: string) => {
    const prefix = "@noopolis/" + oldPrefixes[as] + "-";
    return e.slug === current(name.startsWith(prefix) ? name.slice(prefix.length) : name);
  };
  const entry = index.entries.find((e) => e.kind === kind && named(e, kind))
    // Newsrooms that used to be listed as societies are organizations carrying their default world.
    ?? index.entries.find((e) => kind === "society" && e.kind === "organization" && !!e.world && named(e, "society"));
  if (entry) return entry;
  const known = index.entries.filter((e) => e.kind === kind).map((e) => e.slug);
  throw new BoundaryError(`No ${kind} named ${name}. Available: ${known.join(", ")}.`);
}

/** The project an entry creates, with a fresh identity. A skin or world preset creates its preview project in it. */
export async function registryProject(entry: RegistryEntry): Promise<Society> {
  const { registryDocument } = await import("@noopolis/builder/presets");
  const society = validateSociety(registryDocument(entryRef(entry)));
  return reidProject(society, uid(society.name));
}

export function findBehavior(index: RegistryIndex, name: string): RegistryEntry {
  const slug = name.replace(/^behaviors?\//, "");
  const entry = index.entries.find((e) => e.kind === "behavior" && e.slug === slug);
  if (entry) return entry;
  const known = index.entries.filter((e) => e.kind === "behavior").map((e) => e.slug);
  throw new BoundaryError(`No behavior named ${name}. Available: ${known.join(", ")}.`);
}

async function emptyTarget(dir: string): Promise<void> {
  const entries = await fs.readdir(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (entries?.some((name) => name !== ".DS_Store")) throw new BoundaryError(`Folder is not empty: ${dir}`);
  await fs.mkdir(dir, { recursive: true });
}

/** Writes noopolis.json and the Spawnfile sources. Resolves { dir, entry, files }. */
export interface CreateOptions { kind: string; name: string; dir?: string | undefined; cwd?: string; behavior?: string | undefined }

export async function createProject({ kind, name, dir, cwd = process.cwd(), behavior }: CreateOptions): Promise<{ dir: string; entry: RegistryEntry; files: string[] }> {
  const index = await registryIndex();
  const entry = findEntry(index, kind, name);
  const society = await registryProject(entry);
  // The project runs by the named preset in its own skin: behavior and costume combine freely.
  if (behavior) society.behavior = entryRef(findBehavior(index, behavior));
  const target = path.resolve(cwd, dir ?? entry.slug);
  const files: ProjectFiles = {
    ...compileProject(society, liveSessionFiles),
    "noopolis.json": JSON.stringify({ format: FORMAT, society: stripWorldSidecars(society).design }, null, 2) + "\n",
  };
  await emptyTarget(target);
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(target, cleanRelative(rel));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, { flag: "wx" });
  }
  return { dir: target, entry, files: Object.keys(files).sort() };
}
