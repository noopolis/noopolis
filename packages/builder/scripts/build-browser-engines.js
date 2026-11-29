import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writePayload } from "./write-payload.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const dirs = process.argv.slice(2);
if (dirs.length !== 2) throw Error("Pass the paths to the built Simfile and Spawnfile packages, in that order.");
const packages = ["simfile", "spawnfile"].map((name, idx) => {
  const dir = path.resolve(dirs[idx]);
  const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
  const entry = pkg.exports?.["./browser"];
  const target = typeof entry === "string" ? entry : entry?.import || entry?.default;
  if (pkg.name !== name || typeof target !== "string") throw Error(name + " needs a built ./browser public export.");
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
  return { name, version: pkg.version, commit, entry: path.resolve(dir, target), dir };
});
const result = await build({
  absWorkingDir: root,
  stdin: { contents: [
    "import { createBrowserWorld } from " + JSON.stringify(packages[0].entry) + ";",
    "import { createBrowserOrganization } from " + JSON.stringify(packages[1].entry) + ";",
    'import { openLiveSession, attachLiveWorker } from "./src/live/live-runtime.js";',
    'export { sessionInput } from "./src/live/live-input.js";',
    'export { recordedTick } from "./src/live/live-runtime.js";',
    "const engines = { createBrowserWorld, createBrowserOrganization };",
    "export const createSession = (input) => openLiveSession(input, engines);",
    'if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope) attachLiveWorker(self, engines);',
  ].join("\n"), resolveDir: root, sourcefile: "noopolis-browser-entry.js" },
  bundle: true, minify: true, legalComments: "eof", format: "iife", globalName: "NoopolisPreview", platform: "browser", target: "es2022", write: false, metafile: true,
});
const source = result.outputFiles[0].contents;
const provenance = packages.map(({ name, version, commit }) => ({ name, version, commit }));
const moduleFooter = "\nexport const { createSession, sessionInput, recordedTick } = NoopolisPreview;\n";
const workerSha256 = createHash("sha256").update(source).digest("hex");
const sha256 = createHash("sha256").update(source).update(moduleFooter).digest("hex");
const notices = new Set(packages.map(({ name, dir }) => name + "\n" + readFileSync(path.join(dir, "LICENSE"), "utf8")));
for (const file of Object.keys(result.metafile.inputs)) {
  const match = /^(.*\/node_modules\/((?:@[^/]+\/)?[^/]+))\//.exec(path.resolve(root, file));
  if (!match) continue;
  const license = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENSE-MIT", "LICENSE.MIT"].find(name => existsSync(path.join(match[1], name)));
  if (license) notices.add(match[2] + "\n" + readFileSync(path.join(match[1], license), "utf8"));
}
const licenses = [...notices].sort().join("\n");
const artifact = { provenance, sha256, workerSha256, moduleFooter, licenses, gzip: gzipSync(source, { level: 9 }).toString("base64") };
await writePayload(new URL("../src/live/browser-engine-payload.json", import.meta.url), JSON.stringify(artifact) + "\n");
console.log("Built public browser engines", sha256, source.length, "bytes");
