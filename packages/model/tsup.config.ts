import { defineConfig } from "tsup";

// The model, standalone camera math, and Node-only folder reader keep dependencies external.
// Declarations come from tsc -b, which writes them to types/.
export default defineConfig({
  entry: { index: "src/index.ts", folder: "src/folder/index.ts", "orbit-camera": "src/project/orbit-camera.ts" },
  format: ["esm"],
  platform: "neutral",
  target: "es2022",
  clean: true,
});
