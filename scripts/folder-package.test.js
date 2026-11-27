import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

test("the npm tarball contains every local module needed by the installed folder exporter", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const [graph, pack] = await Promise.all([
    build({ absWorkingDir: root, entryPoints: ["bin/noopolis.js", "bin/start.js"], bundle: true, platform: "node",
      format: "esm", packages: "external", write: false, metafile: true, outdir: "dist", logLevel: "silent" }),
    promisify(execFile)("npm", ["pack", "--offline", "--dry-run", "--ignore-scripts", "--json"], { cwd: root }),
  ]);
  const contents = new Set(JSON.parse(pack.stdout)[0].files.map(file => file.path));
  assert.deepEqual(Object.keys(graph.metafile.inputs).filter(file => !contents.has(file)), []);
});
