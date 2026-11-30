import { defineConfig } from "tsup";

// The published CLI. Dependencies stay external; the builder and registry install beside it.
export default defineConfig({
  entry: { noopolis: "bin/noopolis.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "dist",
  clean: true,
});
