// Usage: node scripts/build-registry.ts [--check]
// Writes one package per Library preset into packages/registry. --check only reports drift.
import { lstat, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { prefixes, registryFiles } from "./registry-packages.ts";

export const registryRoot = fileURLToPath(new URL("../packages/registry/", import.meta.url));
const generated = new RegExp("^(" + Object.values(prefixes).filter((p) => p !== "org").join("|") + ")-");

const packageDirs = (files: Map<string, string>): Set<string> =>
  new Set([...files.keys()].map((rel) => rel.split("/")[0] ?? rel).filter((dir) => dir !== "registry.json"));

/** Paths that differ from the generated registry, including stale package folders. */
export async function registryDrift(root = registryRoot, files = registryFiles()): Promise<string[]> {
  const drift: string[] = [];
  for (const [rel, content] of files)
    if ((await readFile(path.join(root, rel), "utf8").catch(() => null)) !== content) drift.push(rel);
  const dirs = packageDirs(files);
  for (const name of await readdir(root))
    if (generated.test(name) && !dirs.has(name)) drift.push(name + "/");
  for (const dir of dirs) {
    const link = await lstat(path.join(root, dir, "CLAUDE.md")).catch(() => null);
    if (!link?.isSymbolicLink()) drift.push(dir + "/CLAUDE.md");
  }
  return drift;
}

export async function writeRegistry(root = registryRoot, files = registryFiles()): Promise<void> {
  const dirs = packageDirs(files);
  for (const name of await readdir(root))
    if (generated.test(name) && !dirs.has(name)) await rm(path.join(root, name), { recursive: true });
  for (const [rel, content] of files) {
    const file = path.join(root, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }
  for (const dir of dirs) {
    const link = path.join(root, dir, "CLAUDE.md");
    if (!(await lstat(link).catch(() => null))) await symlink("AGENTS.md", link);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--check")) {
    const drift = await registryDrift();
    if (drift.length) {
      console.error("Registry is out of date. Run pnpm registry.\n" + drift.join("\n"));
      process.exitCode = 1;
    }
  } else {
    await writeRegistry();
    console.log("Wrote " + registryFiles().size + " registry files.");
  }
}
