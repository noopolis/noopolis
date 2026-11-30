import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "esbuild";
import { test } from "vitest";

const root = fileURLToPath(new URL(".", import.meta.url));

// Bundle the session from its sources, keeping packages external but noting every package it names.
function packagesNamed(found: Set<string>): Plugin {
  return {
    name: "packages-named",
    setup(b) {
      b.onResolve({ filter: /^[^./]/ }, (args) => {
        found.add(args.path);
        return { external: true };
      });
    },
  };
}

test("the live session and its engine worker reach street layout only, never three.js or a drawing folder", async () => {
  const named = new Set<string>();
  const graph = await build({ absWorkingDir: root, entryPoints: ["index.ts", "live-runtime.ts", "live-input.ts"], bundle: true,
    platform: "neutral", format: "esm", plugins: [packagesNamed(named)], write: false, metafile: true, outdir: "out", logLevel: "silent" });
  const inputs = Object.keys(graph.metafile.inputs);
  assert.ok(inputs.some((file) => file.includes("/worlds/engines/street/layout/")), "the session reads the street layout");
  assert.deepEqual(inputs.filter((file) => /\/worlds\/(engines\/[^/]+|shared)\/(three|view)\/|\/worlds\/(host\/|manifest\.ts)/.test(file)), []);
  assert.deepEqual([...named].filter((name) => name === "three" || name.startsWith("three/")), []);
});
