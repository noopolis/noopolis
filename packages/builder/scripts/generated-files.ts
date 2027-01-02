// The files built only from this repository, which git ignores: the registry index and the project check payload.
// Whatever reads them calls ensureGenerated() first (Vite's dev server and build through generatedFiles(), so also
// pnpm start; the tests' global setup; pnpm typecheck; pnpm install), so a pull, a fresh clone or an edited preset
// never leaves one missing or stale. Usage: node --conditions=noopolis-source scripts/generated-files.ts
import { readdir, readFile, stat, utimes } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { Plugin } from "vite";
import { kindFolders } from "@noopolis/model";
import { readRegistryEntries, registryIndex } from "@noopolis/model/folder";
import { buildProjectChecks, checkPayloadFile, checkPayloadSources } from "./build-project-checks.ts";
import { worldFile, worldSources, writeWorldCode } from "./society-world-code.ts";
import { writePayload } from "./write-payload.ts";

export const registryRoot = path.dirname(createRequire(import.meta.url).resolve("@noopolis/registry/package.json"));

/** registry.json as the entry folders under root describe it. */
export async function registryJson(root = registryRoot): Promise<string> {
  return JSON.stringify(registryIndex(await readRegistryEntries(root)), null, 2) + "\n";
}

/** Writes root's registry.json when it is missing or differs from its entry folders, which are cheap to read. */
export async function ensureRegistryIndex(root = registryRoot): Promise<boolean> {
  const file = path.join(root, "registry.json"), json = await registryJson(root);
  if ((await readFile(file, "utf8").catch(() => null)) === json) return false;
  await writePayload(pathToFileURL(file), json);
  return true;
}

// The newest modification time of these files and everything under these folders.
async function newest(paths: readonly string[]): Promise<number> {
  let latest = 0;
  for (const item of paths) {
    const info = await stat(item).catch(() => null);
    if (!info) continue;
    latest = Math.max(latest, info.mtimeMs);
    if (info.isDirectory())
      latest = Math.max(latest, await newest((await readdir(item)).map((name) => path.join(item, name))));
  }
  return latest;
}

/** Runs build when target is missing or older than one of its sources, then marks target as current. */
export async function ensureFresh(target: string, sources: readonly string[], build: () => Promise<void>): Promise<boolean> {
  const built = await stat(target).then((info) => info.mtimeMs, () => -1);
  if (built >= 0 && built >= await newest(sources)) return false;
  await build();
  const now = new Date();
  await utimes(target, now, now); // a build that wrote the same bytes still counts as current
  return true;
}

/** Where the generated files live and what they are built from; tests point them at copies. */
export interface GeneratedTargets {
  registry: string;
  world?: boolean;
  payload: { file: string; sources: readonly string[]; build: () => Promise<void> };
}
export const generatedTargets = (): GeneratedTargets =>
  ({ world:true, registry: registryRoot, payload: { file: checkPayloadFile, sources: checkPayloadSources(), build: buildProjectChecks } });

/** Brings every generated file up to date and names the ones it wrote. */
export async function ensureGenerated(targets = generatedTargets()): Promise<string[]> {
  const { registry, payload } = targets, written: string[] = [];
  if (targets.world && await writeWorldCode()) written.push(worldFile);
  if (await ensureRegistryIndex(registry)) written.push(path.join(registry, "registry.json"));
  if (await ensureFresh(payload.file, payload.sources, payload.build)) written.push(payload.file);
  return written;
}

/** Generates the files when the dev server or a build starts, and in dev again whenever one of their sources changes. */
export function generatedFiles(targets = generatedTargets()): Plugin {
  const sources = [...Object.values(kindFolders).map((folder) => path.join(targets.registry, folder)), ...targets.payload.sources, ...(targets.world ? worldSources : [])];
  return {
    name: "noopolis-generated-files",
    async buildStart() {
      await ensureGenerated(targets);
    },
    configureServer(server) {
      server.watcher.add(sources);
      server.watcher.on("all", (_event, file) => {
        if (file.startsWith(worldFile)) return;
        if (sources.some((source) => file === source || file.startsWith(source + path.sep)))
          ensureGenerated(targets).catch((error: unknown) => server.config.logger.error(String(error)));
      });
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const file of await ensureGenerated()) console.log("Wrote " + path.relative(process.cwd(), file) + ".");
