// Reads and saves declared run targets in .noopolis/run-targets.json inside the open project folder.
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { defaultRunTargets, validateRunTargets, type RunTargetsFile } from "@noopolis/model";
import { BoundaryError, ensureDirContained, inspectContained, readContained, withFolderLock } from "@noopolis/model/folder";

const TARGETS_PATH = ".noopolis/run-targets.json";

export async function loadRunTargets(root: string): Promise<RunTargetsFile> {
  const buf = await readContained(root, TARGETS_PATH, 256_000);
  if (!buf) return defaultRunTargets();
  try {
    return validateRunTargets(JSON.parse(buf.toString("utf8")));
  } catch {
    throw new BoundaryError("Could not read .noopolis/run-targets.json.", 422);
  }
}

export async function saveRunTargets(root: string, input: unknown): Promise<RunTargetsFile> {
  let valid: RunTargetsFile;
  try {
    valid = validateRunTargets(input);
  } catch (error) {
    throw new BoundaryError(error instanceof Error ? error.message : "Invalid run targets.", 422);
  }
  return withFolderLock(root, async () => {
    await ensureDirContained(root, ".noopolis");
    const tmp = path.join(root, ".noopolis", ".run-targets-" + randomUUID());
    try {
      await fs.writeFile(tmp, JSON.stringify(valid, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      await inspectContained(root, TARGETS_PATH);
      await fs.rename(tmp, path.join(root, TARGETS_PATH));
    } finally {
      await fs.rm(tmp, { force: true });
    }
    return valid;
  });
}
