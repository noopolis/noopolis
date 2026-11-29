import { randomUUID } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// The running editor and tests may import these files while Vite builds the offline app.
export async function writePayload(target, contents) {
  try {
    if (await readFile(target, "utf8") === contents) return;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const pending = fileURLToPath(target) + "." + randomUUID() + ".tmp";
  try {
    await writeFile(pending, contents, { flag: "wx" });
    await rename(pending, target);
  } finally {
    await rm(pending, { force: true });
  }
}
