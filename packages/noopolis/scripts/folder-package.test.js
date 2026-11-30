import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../", import.meta.url));
const builder = path.resolve(root, "../builder");

async function packed(cwd) {
  const { stdout } = await promisify(execFile)("npm", ["pack", "--offline", "--dry-run", "--ignore-scripts", "--json"], { cwd });
  return new Set(JSON.parse(stdout)[0].files.map((file) => file.path));
}

// Follow the CLI into the builder modules it imports. Every other package stays external.
const builderOnly = {
  name: "builder-only",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => (args.path.startsWith("@noopolis/builder/") ? undefined : { external: true }));
  },
};

test("the npm tarballs contain every local module needed by the installed CLI", async () => {
  const [graph, cli, ui] = await Promise.all([
    build({ absWorkingDir: root, entryPoints: ["bin/noopolis.js", "bin/start.js"], bundle: true, platform: "node",
      format: "esm", plugins: [builderOnly], write: false, metafile: true, outdir: "dist", logLevel: "silent" }),
    packed(root),
    packed(builder),
  ]);
  const missing = Object.keys(graph.metafile.inputs).filter((file) => {
    const inBuilder = path.relative(builder, path.resolve(root, file));
    return inBuilder.startsWith("..") ? !cli.has(file) : !ui.has(inBuilder);
  });
  assert.deepEqual(missing, []);
  assert.ok(Object.keys(graph.metafile.inputs).some((file) => file.endsWith("server/create.js")));
  assert.ok(ui.has("dist/index.html"), "Build the builder before packing the CLI.");
});
