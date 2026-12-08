// Simfile 0.0.x builds a world sidecar only from a source root that holds its own `src/world-artifact`,
// `package.json`, `package-lock.json` and a regular `node_modules`, and that also holds the Simfile.
// An exported Noopolis folder is none of that, so each run stages a private source root in the system
// temp folder: the project's Simfile and composed/ files, a copy of the simfile sources and lock, and
// the runtime packages it needs, copied as real files (the lock authority rejects links).
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { cp, lstat, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const PROJECT_DIR = "project";
const isSource = (file) => !/\.test(?:-helper)?\.ts$/u.test(file);

const readJson = async (file) => JSON.parse(await readFile(file, "utf8"));

/** Top-level package names the simfile runtime needs: its dependencies, transitively, as installed. */
const runtimeClosure = async (simfileRoot) => {
  const modules = path.join(simfileRoot, "node_modules");
  const queue = Object.keys((await readJson(path.join(simfileRoot, "package.json"))).dependencies ?? {});
  const seen = new Set();
  while (queue.length > 0) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    let manifest;
    try { manifest = await readJson(path.join(modules, name, "package.json")); } catch { continue; }
    seen.add(name);
    for (const group of [manifest.dependencies, manifest.optionalDependencies]) {
      queue.push(...Object.keys(group ?? {}));
    }
  }
  return [...seen].sort();
};

/** Stages a private source root for one run and returns its Simfile path. */
export const stageComposedProject = async ({ simfileRoot, projectRoot, runId }) => {
  const key = createHash("sha256").update(`${projectRoot}\0${runId}`).digest("hex").slice(0, 16);
  const root = path.join(await realpath(os.tmpdir()), `noopolis-composed-${key}`);
  await rm(root, { recursive: true, force: true });
  await mkdir(root, { recursive: true });
  await cp(path.join(simfileRoot, "src"), path.join(root, "src"), {
    recursive: true,
    filter: (source) => isSource(source),
  });
  for (const file of ["package.json", "package-lock.json"]) {
    await writeFile(path.join(root, file), await readFile(path.join(simfileRoot, file)));
  }
  for (const name of await runtimeClosure(simfileRoot)) {
    await mkdir(path.dirname(path.join(root, "node_modules", name)), { recursive: true });
    await cp(path.join(simfileRoot, "node_modules", name), path.join(root, "node_modules", name), {
      mode: constants.COPYFILE_FICLONE, recursive: true, verbatimSymlinks: true,
    });
  }
  // The Simfile sits one folder down so its own project root holds no package.json: only the
  // toolchain lock then vouches for packages, and the receipt finds each of them exactly once.
  const project = path.join(root, PROJECT_DIR);
  await mkdir(project, { recursive: true });
  await writeFile(path.join(project, "Simfile"), await readFile(path.join(projectRoot, "Simfile")));
  await cp(path.join(projectRoot, "composed"), path.join(project, "composed"), { recursive: true });
  if ((await lstat(root)).isSymbolicLink()) throw new TypeError("composed stage root must not be a link");
  return Object.freeze({ root, simfilePath: path.join(project, "Simfile"), composer: `${PROJECT_DIR}/composed/world/composer.mjs` });
};
