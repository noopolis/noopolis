import { defineConfig } from "tsup";

// The published CLI. The builder modules it runs are bundled, because parts of the builder source are
// TypeScript and Node does not strip types inside node_modules. Other dependencies, the registry and
// the builder's static build install beside it.
export default defineConfig({
  entry: { noopolis: "bin/noopolis.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
  noExternal: [/^@noopolis\/builder(\/|$)/],
});
