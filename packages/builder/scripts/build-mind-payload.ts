import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { writePayload } from "./write-payload.ts";

const dirs = process.argv.slice(2);
const [sessionDir, harnessDir, moltnetDir, spawnfileDir, toolsDir] = dirs;
if (!sessionDir || !harnessDir || !moltnetDir || !spawnfileDir || dirs.length > 5) {
  throw Error("Pass <daimon session> <daimon harness> <moltnet> <spawnfile> [daimon tools].");
}

const head = (dir: string): string => execFileSync("git", ["rev-parse", "HEAD"], { cwd: dir, encoding: "utf8" }).trim();
const file = (dir: string, relative: string): string => {
  const target = path.resolve(dir, relative);
  if (!existsSync(target)) throw Error("Missing " + target);
  return target;
};

const session = file(sessionDir, "src/pi/browser/PiBrowserSession.ts");
const harnessMind = file(harnessDir, "src/pi/browser/index.ts");
const harnessBudget = file(harnessDir, "src/browser/runBudget.ts");
const harnessModels = file(harnessDir, "src/pi/browser/piBrowserModels.ts");
const moltnet = file(moltnetDir, "browser/src/index.ts");
const organization = file(spawnfileDir, "src/browser/createBrowserOrganization.ts");
const pilot = file(spawnfileDir, "src/browser/pilot.test-helper.ts");
const tools = toolsDir ? file(toolsDir, "src/browser/moltnetTools.ts") : null;
const receipts = toolsDir ? file(toolsDir, "src/browser/toolReceipts.ts") : null;

const quote = (value: string): string => JSON.stringify(value);
const lines = [
  `export { PiBrowserSession as SessionPiBrowserSession } from ${quote(session)};`,
  `export { createPiBrowserMind, PiBrowserSession as HarnessPiBrowserSession } from ${quote(harnessMind)};`,
  `export { RunBudget } from ${quote(harnessBudget)};`,
  `export { resolveBrowserModel } from ${quote(harnessModels)};`,
  `export { memoryTransport } from ${quote(moltnet)};`,
  `export { createBrowserOrganization } from ${quote(organization)};`,
  `export { pilotFiles } from ${quote(pilot)};`,
  `export { createAssistantMessageEventStream, fauxAssistantMessage, registerFauxProvider, streamSimple } from "@earendil-works/pi-ai/base";`,
  `import { Type } from "typebox";`,
  "export const roomTools = (transport, token, agentId) => {",
  "  const roomId = (target) => String(target).replace(/^room:/, '');",
  "  const text = (value) => ({ content: [{ type: 'text', text: value }], details: {} });",
  "  return [",
  "    { name: 'moltnet_send', label: 'Send', description: 'Send a room message', parameters: Type.Object({ network: Type.String(), target: Type.String(), text: Type.String() }),",
  "      execute: async (_id, params) => { const accepted = await transport.send({ target: { kind: 'room', room_id: roomId(params.target) }, from: { type: 'agent', id: agentId }, parts: [{ kind: 'text', text: params.text }] }, { token }); return { ...text('sent'), details: accepted }; } },",
  "    { name: 'moltnet_read', label: 'Read', description: 'Read a room', parameters: Type.Object({ network: Type.String(), target: Type.String() }),",
  "      execute: async (_id, params) => { const page = await transport.roomMessages(roomId(params.target), { limit: 10 }, { token }); return { ...text('read'), details: page }; } },",
  "  ];",
  "};",
];
if (tools && receipts && toolsDir) {
  lines.push(`export { createBrowserMoltnetTools } from ${quote(tools)};`);
  lines.push(`export { memoryToolReceiptStore } from ${quote(receipts)};`);
  lines.push(`export { browserHash } from ${quote(file(toolsDir, "src/browser/sha256.ts"))};`);
}

const result = await build({
  stdin: { contents: lines.join("\n"), resolveDir: path.resolve(harnessDir), sourcefile: "noopolis-mind-entry.js" },
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  keepNames: true,
  legalComments: "none",
  write: false,
  plugins: [{
    name: "typescript-js-specifiers",
    setup(build) {
      build.onResolve({ filter: /^\.{1,2}\/.*\.js$/ }, (args) => {
        if (!args.importer || args.importer.includes("node_modules")) return;
        if (args.path.endsWith("moltnet/browser/src/index.js")) return { path: file(moltnetDir, "browser/src/index.ts") };
        const candidate = path.resolve(path.dirname(args.importer), args.path.replace(/\.js$/, ".ts"));
        if (existsSync(candidate)) return { path: candidate };
      });
    },
  }],
});
const output = result.outputFiles[0];
if (!output) throw Error("esbuild wrote no mind payload");
const provenance = [
  { name: "daimon-session", ref: "feat/pi-browser-session", commit: head(sessionDir) },
  { name: "daimon-harness", ref: "feat/browser-harness", commit: head(harnessDir) },
  { name: "daimon-tools", ref: "feat/browser-tools", commit: toolsDir ? head(toolsDir) : null },
  { name: "moltnet", ref: "main", commit: head(moltnetDir) },
  { name: "spawnfile", ref: "feat/browser-mind", commit: head(spawnfileDir) },
];
const artifact = { provenance, gzip: gzipSync(output.contents, { level: 9 }).toString("base64") };
await writePayload(new URL("./mind-payload.json", import.meta.url), JSON.stringify(artifact) + "\n");
console.log("Built mind payload", output.contents.length, "bytes", JSON.stringify(provenance));
