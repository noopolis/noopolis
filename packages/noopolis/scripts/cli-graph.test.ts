import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";
import { test } from "vitest";

const root = fileURLToPath(new URL("../", import.meta.url));

// Bundle the CLI as tsup does, following the builder modules it imports; note every other package it names.
function builderOnly(named: Set<string>): Plugin {
  return {
    name: "builder-only",
    setup(b) {
      b.onResolve({ filter: /^[^./]/ }, (args) => {
        if (args.path.startsWith("@noopolis/builder/")) return undefined;
        named.add(args.path);
        return { external: true };
      });
    },
  };
}

test("the CLI bundle holds street layout only, never three.js or a drawing folder", async () => {
  const named = new Set<string>();
  const graph = await build({ absWorkingDir: root, entryPoints: ["bin/noopolis.ts"], bundle: true, platform: "node",
    format: "esm", plugins: [builderOnly(named)], write: false, metafile: true, outdir: "out", logLevel: "silent" });
  const inputs = Object.keys(graph.metafile.inputs);
  assert.ok(inputs.some((file) => file.includes("/worlds/engines/street/layout/")), "the CLI reads the street layout");
  assert.deepEqual(inputs.filter((file) => /\/worlds\/(engines\/[^/]+|shared)\/(three|view)\/|\/worlds\/(host\/|manifest\.ts)/.test(file)), []);
  assert.deepEqual([...named].filter((name) => name === "three" || name.startsWith("three/")), []);
});
