// Create a project folder from a Noopolis registry package.
import { createRequire } from "node:module";
import { promises as fs } from "node:fs";
import path from "node:path";
import { FORMAT, uid, validateSociety, reidProject } from "@noopolis/builder/core";
import { projectFiles } from "@noopolis/builder/export";
import { BoundaryError, cleanRelative } from "@noopolis/builder/folder";
import type { Society } from "./types.ts";

export const projectKinds = ["society", "organization", "team", "skin"];

export interface RegistryEntry { kind: string; slug: string; package: string; name: string; description: string; version: string }
export interface RegistryIndex { format: string; entries: RegistryEntry[] }

export async function registryIndex(): Promise<RegistryIndex> {
  const file = createRequire(import.meta.url).resolve("@noopolis/registry/registry.json");
  return JSON.parse(await fs.readFile(file, "utf8")) as RegistryIndex;
}

export function findEntry(index: RegistryIndex, kind: string, name: string): RegistryEntry {
  if (!projectKinds.includes(kind)) throw new BoundaryError(`Choose a kind: ${projectKinds.join(", ")}.`);
  const entry = index.entries.find((e) => e.kind === kind && (e.slug === name || e.package === name));
  if (entry) return entry;
  const known = index.entries.filter((e) => e.kind === kind).map((e) => e.slug);
  throw new BoundaryError(`No ${kind} named ${name}. Available: ${known.join(", ")}.`);
}

// Look beside the CLI first, then in the current project.
function resolvePackageFile(entry: RegistryEntry, cwd: string): string {
  for (const from of [import.meta.url, path.join(cwd, "package.json")]) {
    try {
      return createRequire(from).resolve(entry.package + "/noopolis.json");
    } catch {
      // Not installed there: try the next location.
    }
  }
  throw new BoundaryError(`Install ${entry.package} first: npm install ${entry.package}`);
}

export async function registryProject(entry: RegistryEntry, cwd = process.cwd()): Promise<Society> {
  const data = JSON.parse(await fs.readFile(resolvePackageFile(entry, cwd), "utf8")) as { format?: unknown; society?: unknown } | null;
  if (data?.format !== FORMAT) throw new BoundaryError(`${entry.package} is not a ${FORMAT} design.`);
  const society = validateSociety(data.society) as Society;
  // The Library gives every created project a fresh identity.
  return reidProject(society, uid(society.name)) as Society;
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
export interface CreateOptions { kind: string; name: string; dir?: string | undefined; cwd?: string }

export async function createProject({ kind, name, dir, cwd = process.cwd() }: CreateOptions): Promise<{ dir: string; entry: RegistryEntry; files: string[] }> {
  const entry = findEntry(await registryIndex(), kind, name);
  const society = await registryProject(entry, cwd);
  const target = path.resolve(cwd, dir ?? entry.slug);
  const files: Record<string, string> = {
    ...(projectFiles(society) as Record<string, string>),
    "noopolis.json": JSON.stringify({ format: FORMAT, society }, null, 2) + "\n",
  };
  await emptyTarget(target);
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(target, cleanRelative(rel));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content, { flag: "wx" });
  }
  return { dir: target, entry, files: Object.keys(files).sort() };
}
