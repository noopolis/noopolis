// Usage: node --conditions=noopolis-source scripts/build-registry.ts [--check]
// Writes packages/registry/registry.json, the git-ignored index of every entry manifest; pnpm install runs it.
// --check only reports drift.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readRegistryEntries, registryIndex } from "@noopolis/model/folder";

export const registryRoot = fileURLToPath(new URL("../packages/registry/", import.meta.url));
export const indexFile = path.join(registryRoot, "registry.json");

/** registry.json as the entry folders under root describe it. */
export async function registryJson(root = registryRoot): Promise<string> {
  return JSON.stringify(registryIndex(await readRegistryEntries(root)), null, 2) + "\n";
}

export async function registryDrift(root = registryRoot): Promise<boolean> {
  return (await readFile(path.join(root, "registry.json"), "utf8").catch(() => null)) !== (await registryJson(root));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes("--check")) {
    if (await registryDrift()) {
      console.error("packages/registry/registry.json is out of date. Run pnpm registry.");
      process.exitCode = 1;
    }
  } else {
    await writeFile(indexFile, await registryJson());
    console.log("Wrote packages/registry/registry.json.");
  }
}
