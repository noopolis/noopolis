import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

// The running editor and tests may import these files while Vite builds the offline app.
export async function writePayload(target: URL, contents: string): Promise<void> {
  try {
    if (await readFile(target, "utf8") === contents) return;
  } catch (error) {
    if (!missing(error)) throw error;
  }
  const pending = fileURLToPath(target) + "." + randomUUID() + ".tmp";
  try {
    await writeFile(pending, contents, { flag: "wx" });
    await rename(pending, target);
  } finally {
    await rm(pending, { force: true });
  }
}
