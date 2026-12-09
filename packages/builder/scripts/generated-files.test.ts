// The generated files come back whenever a reader starts: deleted, or older than what they are built from.
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, test } from "vitest";
import { kindFolders } from "@noopolis/model";
import { ensureFresh, generatedFiles, registryJson, registryRoot, type GeneratedTargets } from "./generated-files.ts";

const dir = await mkdtemp(path.join(tmpdir(), "noopolis-generated-"));
afterAll(() => rm(dir, { recursive: true, force: true }));

// A copy of the registry's entry folders and a stand-in payload built from one source file.
const registry = path.join(dir, "registry");
for (const folder of Object.values(kindFolders)) await cp(path.join(registryRoot, folder), path.join(registry, folder), { recursive: true });
const source = path.join(dir, "source.txt"), file = path.join(dir, "payload.json");
await writeFile(source, "one");
let builds = 0;
const targets: GeneratedTargets = { registry, payload: { file, sources: [source], build: async () => {
  builds++;
  await writeFile(file, JSON.stringify(await readFile(source, "utf8")));
} } };

// Starts the reader the way Vite's dev server and build do: the plugin's start hook.
async function startReader(): Promise<void> {
  const hook = generatedFiles(targets).buildStart;
  const start = typeof hook === "function" ? hook : hook?.handler;
  await start?.call({} as never, {} as never);
}

test("starting a reader writes the registry index and the payload when they are missing", async () => {
  await startReader();
  assert.equal(await readFile(path.join(registry, "registry.json"), "utf8"), await registryJson(registry));
  assert.equal(await readFile(file, "utf8"), '"one"');
  await rm(path.join(registry, "registry.json"));
  await rm(file);
  await startReader();
  assert.equal(await readFile(path.join(registry, "registry.json"), "utf8"), await registryJson(registry));
  assert.equal(await readFile(file, "utf8"), '"one"');
});

test("an edited preset rewrites the registry index the next time a reader starts", async () => {
  await startReader();
  const entry = path.join(registry, kindFolders.skin, "metropolis", "entry.json");
  const manifest = JSON.parse(await readFile(entry, "utf8")) as { name: string };
  await writeFile(entry, JSON.stringify({ ...manifest, name: "Renamed metropolis" }, null, 2) + "\n");
  await startReader();
  assert.match(await readFile(path.join(registry, "registry.json"), "utf8"), /"Renamed metropolis"/);
});

test("the payload is rebuilt only when a source is newer, and a rebuild with the same bytes counts as current", async () => {
  await startReader();
  const before = builds;
  await startReader();
  assert.equal(builds, before, "a current payload is not rebuilt");
  const older = new Date((await stat(source)).mtimeMs - 5000);
  await utimes(file, older, older);
  await startReader();
  assert.equal(builds, before + 1, "a source newer than the payload rebuilds it");
  await startReader();
  assert.equal(builds, before + 1, "the rebuild, though it wrote the same bytes, is current");
  assert.equal(await ensureFresh(file, [source], targets.payload.build), false);
});
