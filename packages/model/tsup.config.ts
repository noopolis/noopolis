import { defineConfig } from "tsup";

// The isomorphic model and the Node-only folder reader. Dependencies stay external.
// Declarations come from tsc -b, which writes them to types/.
export default defineConfig({
  entry: { index: "src/index.ts", folder: "src/folder/index.ts" },
  format: ["esm"],
  platform: "neutral",
  target: "es2022",
  clean: true,
});
