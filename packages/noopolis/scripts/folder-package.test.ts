import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { build, type Plugin } from "esbuild";
import { test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));
const builder = path.resolve(root, "../builder");

// Lists the files a tarball would hold. pnpm pack has no way to skip the builder's prepack build.
async function packed(cwd: string): Promise<Set<string>> {
  const { stdout } = await promisify(execFile)("npm", ["pack", "--offline", "--dry-run", "--ignore-scripts", "--json"], { cwd });
  const [listing] = JSON.parse(stdout) as { files: { path: string }[] }[];
  return new Set(listing?.files.map((file) => file.path));
}

// Follow the CLI into the builder modules it imports. Every other package stays external.
const builderOnly: Plugin = {
  name: "builder-only",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => (args.path.startsWith("@noopolis/builder/") ? undefined : { external: true }));
  },
};

test("the npm tarballs contain the built CLI and every builder module it imports", async () => {
  const [graph, cli, ui] = await Promise.all([
    build({ absWorkingDir: root, entryPoints: ["bin/noopolis.ts"], bundle: true, platform: "node",
      format: "esm", plugins: [builderOnly], write: false, metafile: true, outdir: "out", logLevel: "silent" }),
    packed(root),
    packed(builder),
  ]);
  const inputs = Object.keys(graph.metafile.inputs);
  const missing = inputs
    .map((file) => path.relative(builder, path.resolve(root, file)))
    .filter((file) => !file.startsWith("..") && !ui.has(file));
  assert.deepEqual(missing, []);
  assert.ok(inputs.some((file) => file.endsWith("server/create.ts")));
  assert.ok(inputs.some((file) => path.resolve(root, file).startsWith(builder + path.sep)), "the CLI imports builder modules");
  assert.ok(cli.has("dist/noopolis.js"), "Build the CLI before packing it: pnpm --filter noopolis build.");
  assert.ok([...cli].some((file) => file.startsWith("exports/")));
  assert.ok(![...cli].some((file) => file.startsWith("bin/") || file.startsWith("server/")), "the tarball ships the build, not the sources");
  assert.ok(ui.has("dist/index.html"), "Build the builder before packing the CLI.");
});
