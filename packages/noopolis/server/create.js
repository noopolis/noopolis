// Create a project folder from a Noopolis registry package.
import { createRequire } from "node:module";
import { promises as fs } from "node:fs";
import path from "node:path";
import { FORMAT, uid, validateSociety } from "@noopolis/builder/model.js";
import { projectFiles } from "@noopolis/builder/spawnfile.js";
import { reidProject } from "@noopolis/builder/project-id.js";
import { BoundaryError, cleanRelative } from "./fsafe.js";

export const projectKinds = ["society", "organization", "team", "skin"];

export async function registryIndex() {
  const file = createRequire(import.meta.url).resolve("@noopolis/registry/registry.json");
  return JSON.parse(await fs.readFile(file, "utf8"));
}

export function findEntry(index, kind, name) {
  if (!projectKinds.includes(kind)) throw new BoundaryError(`Choose a kind: ${projectKinds.join(", ")}.`);
  const entry = index.entries.find((e) => e.kind === kind && (e.slug === name || e.package === name));
  if (entry) return entry;
  const known = index.entries.filter((e) => e.kind === kind).map((e) => e.slug);
  throw new BoundaryError(`No ${kind} named ${name}. Available: ${known.join(", ")}.`);
}

// Look beside the CLI first, then in the current project.
function resolvePackageFile(entry, cwd) {
  for (const from of [import.meta.url, path.join(cwd, "package.json")]) {
    try {
      return createRequire(from).resolve(entry.package + "/noopolis.json");
    } catch {}
  }
  throw new BoundaryError(`Install ${entry.package} first: npm install ${entry.package}`);
}

export async function registryProject(entry, cwd = process.cwd()) {
  const data = JSON.parse(await fs.readFile(resolvePackageFile(entry, cwd), "utf8"));
  if (data?.format !== FORMAT) throw new BoundaryError(`${entry.package} is not a ${FORMAT} design.`);
  const society = validateSociety(data.society);
  // The Library gives every created project a fresh identity.
  return reidProject(society, uid(society.name));
}

async function emptyTarget(dir) {
  const entries = await fs.readdir(dir).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (entries?.some((name) => name !== ".DS_Store")) throw new BoundaryError(`Folder is not empty: ${dir}`);
  await fs.mkdir(dir, { recursive: true });
}

/** Writes noopolis.json and the Spawnfile sources. Resolves { dir, entry, files }. */
export async function createProject({ kind, name, dir, cwd = process.cwd() }) {
  const entry = findEntry(await registryIndex(), kind, name);
  const society = await registryProject(entry, cwd);
  const target = path.resolve(cwd, dir ?? entry.slug);
  const files = {
    ...projectFiles(society),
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
