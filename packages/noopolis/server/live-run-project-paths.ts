// Resolves the Spawnfile project directory for a Noopolis folder (root manifest or revision pointer).
import path from "node:path";
import { readContained } from "@noopolis/model/folder";

export async function resolveProjectSpawnfileDir(root: string): Promise<string | null> {
  for (const name of ["Spawnfile", "Spawnfile.yaml", "Spawnfile.yml", "spawnfile.yaml", "spawnfile.yml"]) {
    if (await readContained(root, name, 64_000)) return root;
  }
  const pointer = await readContained(root, ".noopolis/current.json", 64_000);
  if (pointer) {
    try {
      const parsed = JSON.parse(pointer.toString("utf8")) as { revision?: unknown };
      if (typeof parsed.revision === "string" && /^[a-f0-9]{64}$/.test(parsed.revision)) {
        const revRel = ".noopolis/revisions/" + parsed.revision;
        const manifest = await readContained(root, revRel + "/Spawnfile", 64_000);
        if (manifest) return path.join(root, revRel);
      }
    } catch {
      // Ignore corrupt pointer.
    }
  }
  return null;
}