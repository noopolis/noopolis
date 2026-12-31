import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { writePayload } from "./write-payload.ts";

interface BrowserExport { import?: string; default?: string }
interface PackageManifest { name: string; version: string; exports?: Record<string, string | BrowserExport> }

const root = fileURLToPath(new URL("..", import.meta.url));
const dirs = process.argv.slice(2);
const [simfileDir, spawnfileDir] = dirs;
if (!simfileDir || !spawnfileDir || dirs.length !== 2) throw Error("Pass the paths to the built Simfile and Spawnfile packages, in that order.");
function browserPackage(name: string, folder: string) {
  const dir = path.resolve(folder);
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as PackageManifest;
  if (pkg.name !== name) throw Error("Expected a built " + name + " package.");
  function publicEntry(subpath: string): string {
    const entry = pkg.exports?.[subpath];
    const target = typeof entry === "string" ? entry : entry?.import || entry?.default;
    if (typeof target !== "string") throw Error(name + " needs a built " + subpath + " public export.");
    return path.resolve(dir, target);
  }
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
  return { name, version: pkg.version, commit, publicEntry, dir };
}
const simfile = browserPackage("simfile", simfileDir), spawnfile = browserPackage("spawnfile", spawnfileDir);
// The engine identity a crowd run's record pins, read from the built package the bundle takes it from, as its CLI reads it.
const { engineIdentity } = await import(pathToFileURL(simfile.publicEntry(".")).href) as { engineIdentity(): { version: string; build_sha256: string } };
const simfileEngine = engineIdentity();
const packages = [simfile, spawnfile];
const result = await build({
  absWorkingDir: root,
  // The world worker only needs the street planner. Leave the other engines, map loaders and UI out of its bundle.
  plugins: [{ name: "street-planner", setup(builder) {
    builder.onResolve({ filter: /worlds\/contract\/index\.ts$/ }, args => args.importer.endsWith("/live-accidents.ts")
      ? { path: path.join(root, "src/worlds/engines/street/layout/street-accidents.ts") } : undefined);
    // Cycle placement references the stride via the whole view barrel. The planner needs no view initializers.
    builder.onResolve({ filter: /core\/index\.ts$/ }, args => args.importer.endsWith("/street-cycle-riders.ts")
      ? { path: path.join(root, "src/worlds/core/live-flows.ts") } : undefined);
    // Only the view draws an accident. Its drawing code reads the maps, so it stays out of the worker.
    builder.onResolve({ filter: /street-accident-scene\.ts$/ }, () => ({ path: "drawing", namespace: "street" }));
    builder.onLoad({ filter: /^drawing$/, namespace: "street" }, () => ({ contents: "" }));
    builder.onResolve({ filter: /shared\/layout\/index\.ts$/ }, () => ({ path: "road", namespace: "street" }));
    builder.onLoad({ filter: /^road$/, namespace: "street" }, () => ({
      resolveDir: path.join(root, "src/worlds/shared/layout"),
      contents: ["vehicle-sizes", "vehicle-motion", "car-crash", "car-crash-scene", "footprint-geometry"].map(name => 'export * from "./' + name + '.ts";').join("\n"),
    }));
  } }],
  stdin: { contents: [
    // The exported module runs in Node, and the offline editor runs the same code in a worker.
    // Register the embedded binary for synchronous startup in both environments.
    "import " + JSON.stringify(simfile.publicEntry("./wasm")) + ";",
    "import { createBrowserWorld } from " + JSON.stringify(simfile.publicEntry("./browser")) + ";",
    "import { createBrowserOrganization } from " + JSON.stringify(spawnfile.publicEntry("./browser")) + ";",
    'import { openLiveSession, playLiveSession, attachLiveWorker } from "./src/simulation/live/live-runtime.ts";',
    'export { sessionInput, referencedWorldFiles } from "./src/simulation/live/live-input.ts";',
    'export { recordedTick } from "./src/simulation/live/live-runtime.ts";',
    'import { recordRun } from "./src/simulation/live/live-record.ts";',
    "const engines = { createBrowserWorld, createBrowserOrganization, simfileEngine: " + JSON.stringify(simfileEngine) + " };",
    "export const createSession = (input, wasmCore, record, replay) => openLiveSession(input, engines, wasmCore, record, replay);",
    "export const recordSession = (request, post) => recordRun(request, (pass, record, replay) => openLiveSession(pass, engines, true, record, replay), post);",
    "export const playSession = (input) => playLiveSession(input, engines);",
    'if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) attachLiveWorker(self, engines);',
  ].join("\n"), resolveDir: root, sourcefile: "noopolis-browser-entry.js" },
  bundle: true, minify: true, legalComments: "eof", format: "iife", globalName: "NoopolisPreview", platform: "browser", target: "es2022", write: false, metafile: true,
});
const output = result.outputFiles[0];
if (!output) throw Error("esbuild wrote no browser engine.");
// The pinned world engine compacts walking groups with one argument per surviving group.
// Keep its array and order without exceeding the worker stack. Remove when the upstream copy is bounded.
const source = Buffer.from(output.text.replace(/this\.packets\.push\(\.\.\.(\w+)\)/g, "$1.forEach(packet=>this.packets.push(packet))"));
const provenance = packages.map(({ name, version, commit }) => ({ name, version, commit }));
const moduleFooter = "\nexport const { createSession, playSession, recordSession, sessionInput, recordedTick, referencedWorldFiles } = NoopolisPreview;\n";
const workerSha256 = createHash("sha256").update(source).digest("hex");
const sha256 = createHash("sha256").update(source).update(moduleFooter).digest("hex");
const notices = new Set(packages.map(({ name, dir }) => name + "\n" + readFileSync(path.join(dir, "LICENSE"), "utf8")));
for (const file of Object.keys(result.metafile.inputs)) {
  const match = /^(.*\/node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(path.resolve(root, file));
  const [, folder, name] = match ?? [];
  if (!folder || !name) continue;
  const license = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENSE-MIT", "LICENSE.MIT"].find(candidate => existsSync(path.join(folder, candidate)));
  if (license) notices.add(name + "\n" + readFileSync(path.join(folder, license), "utf8"));
}
const licenses = [...notices].sort().join("\n");
const artifact = { provenance, sha256, workerSha256, moduleFooter, licenses, gzip: gzipSync(source, { level: 9 }).toString("base64") };
await writePayload(new URL("../src/simulation/live/browser-engine-payload.json", import.meta.url), JSON.stringify(artifact) + "\n");
console.log("Built public browser engines", sha256, source.length, "bytes");
