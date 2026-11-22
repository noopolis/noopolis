import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { canalWard } from "../src/canal-ward.js";
import { designFiles } from "../src/io.js";
import { validateSociety } from "../src/model.js";

const [folder, households = "50", ...extra] = process.argv.slice(2);
if (!folder || extra.length) throw Error("Usage: node scripts/export-canal-ward.js NEW_FOLDER [HOUSEHOLDS]");
const society = validateSociety(canalWard(Number(households)));
const files = designFiles(society);
const dest = resolve(folder);
await mkdir(dirname(dest), { recursive: true });
await mkdir(dest);
try {
  for (const [relative, content] of Object.entries(files)) {
    const filename = join(dest, relative);
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(filename, content);
  }
} catch (error) {
  await rm(dest, { recursive: true, force: true });
  throw error;
}
console.log(`Wrote ${society.people.length} residents in ${households} households to ${dest}`);
