import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { writePayload } from "./write-payload.ts";

// Each checkout must sit on its pushed origin/main with its dependencies installed.
const dirs = process.argv.slice(2);
const [daimonDir, spawnfileDir, mnemeDir] = dirs;
if (!daimonDir || !spawnfileDir || !mnemeDir || dirs.length > 3) throw Error("Pass <daimon> <spawnfile> <mneme>.");

const git = (dir: string, ...args: string[]): string => execFileSync("git", args, { cwd: dir, encoding: "utf8" }).trim();
const pushedMain = (dir: string): string => {
  const head = git(dir, "rev-parse", "HEAD");
  if (head !== git(dir, "rev-parse", "origin/main")) throw Error(dir + " is not at origin/main. Fetch and check out origin/main.");
  return head;
};
const file = (dir: string, relative: string): string => {
  const target = path.resolve(dir, relative);
  if (!existsSync(target)) throw Error("Missing " + target);
  return target;
};

const moltnetPackage = file(daimonDir, "node_modules/@noopolis/moltnet/package.json");
const moltnetVersion = (JSON.parse(readFileSync(moltnetPackage, "utf8")) as { version: string }).version;
// Daimon imports Mneme by package name; the payload takes it from the Mneme checkout instead of npm.
const mneme: Record<string, string> = {
  "@noopolis/mneme": file(mnemeDir, "src/index.ts"),
  "@noopolis/mneme/core": file(mnemeDir, "src/core.ts"),
  "@noopolis/mneme/browser": file(mnemeDir, "src/browser/index.ts"),
};

const quote = (value: string): string => JSON.stringify(value);
const daimon = (relative: string): string => quote(file(daimonDir, relative));
const spawnfile = (relative: string): string => quote(file(spawnfileDir, relative));
const lines = [
  `export { PiBrowserSession as SessionPiBrowserSession, PiBrowserSession as HarnessPiBrowserSession, createPiBrowserMind, piBrowserMind, resolveBrowserModel } from ${daimon("src/pi/browser/index.ts")};`,
  `export { RunBudget, createBrowserMoltnetTools, memoryToolReceiptStore, browserHash, openBrowserMemory, startBrowserAgentLoop, BrowserTurnRecorder, browserRuntimeHomeFiles, scrubbedRuntimeHomeFiles, runtimeHomeLedgerStorage, indexedDbFileStore, memoryFileStore, exportBrowserFiles, createWorldVerbSpecs, formatWorldWake, parseWorldWake, WORLD_VERB_SCHEMAS, WORLD_VERBS_CONTRACT } from ${daimon("src/browser/index.ts")};`,
  `export { createMemoryAgentTools, createMemoryToolBinding } from ${daimon("src/pi/memoryToolSpecs.ts")};`,
  `export { readMemoryContext } from "@noopolis/mneme/core";`,
  `export { memoryTransport } from "@noopolis/moltnet";`,
  `export { createBrowserOrganization } from ${spawnfile("src/browser/createBrowserOrganization.ts")};`,
  `export { pilotFiles } from ${spawnfile("src/browser/pilot.test-helper.ts")};`,
  `export { createAssistantMessageEventStream, fauxAssistantMessage, registerFauxProvider, streamSimple, Type } from "@earendil-works/pi-ai/base";`,
];

const result = await build({
  stdin: { contents: lines.join("\n"), resolveDir: path.resolve(daimonDir), sourcefile: "noopolis-mind-entry.js" },
  bundle: true,
  format: "esm",
  platform: "browser",
  conditions: ["mneme-source"],
  target: "es2022",
  minify: true,
  keepNames: true,
  legalComments: "none",
  write: false,
  plugins: [{
    name: "source-checkouts",
    setup(build) {
      build.onResolve({ filter: /^@noopolis\/mneme(\/.*)?$/ }, (args) => {
        const source = mneme[args.path];
        return source ? { path: source } : undefined;
      });
      // Daimon's modules declare no side effects, so the payload leaves out what it never calls (the MCP client
      // and its JSON Schema validator, which reads `self.location` on load and throws in a file:// worker).
      const daimonSource = path.resolve(daimonDir, "src") + path.sep;
      const source = (target: string) => (target.startsWith(daimonSource) ? { path: target, sideEffects: false } : { path: target });
      build.onResolve({ filter: /^\// }, (args) => (args.importer ? undefined : source(args.path)));
      build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, (args) => {
        if (!args.importer || args.importer.includes("node_modules")) return;
        const candidate = path.resolve(path.dirname(args.importer), args.path.replace(/\.js$/, ".ts"));
        if (existsSync(candidate)) return source(candidate);
      });
    },
  }],
});
const output = result.outputFiles[0];
if (!output) throw Error("esbuild wrote no mind payload");
const provenance = [
  { name: "daimon", ref: "main", commit: pushedMain(daimonDir) },
  { name: "spawnfile", ref: "main", commit: pushedMain(spawnfileDir) },
  { name: "mneme", ref: "main", commit: pushedMain(mnemeDir) },
  { name: "moltnet", ref: "npm @noopolis/moltnet@" + moltnetVersion, commit: null },
];
const artifact = { provenance, gzip: gzipSync(output.contents, { level: 9 }).toString("base64") };
await writePayload(new URL("./mind-payload.json", import.meta.url), JSON.stringify(artifact) + "\n");
console.log("Built mind payload", output.contents.length, "bytes", JSON.stringify(provenance));
