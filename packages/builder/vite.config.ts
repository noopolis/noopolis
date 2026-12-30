import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { marketplace } from "./scripts/vite-marketplace.ts";
import { staticPages } from "./scripts/vite-static.ts";
import { appShell } from "./scripts/vite-shell.ts";
import { cityMaps } from "./scripts/vite-city-maps.ts";
import { generatedFiles } from "./scripts/generated-files.ts";
import { retryDynamicImports } from "./scripts/vite-retry-imports.ts";

// The editor builds from the model's TypeScript source, so a workspace build never bundles a stale dist/.
const model = path.dirname(createRequire(import.meta.url).resolve("@noopolis/model/package.json"));

// Loading an editor or model module runs nothing the page relies on: only the entry, its boot module and the
// stylesheets act when imported. Declaring that lets the bundler drop every module a page never calls, so the
// Projects page loads without the catalog, the cities or the street engine behind the barrels it imports.
const actsOnLoad = (id: string): boolean =>
  !/\/packages\/(builder|model|ui)\/src\//.test(id) || /\/src\/app\/(entry|main)\.ts$/.test(id);

// The CLI's `pnpm start <folder>` adds the folder API plugin; this config knows nothing of it.
export default defineConfig({
  base: "./",
  // The authored body models (blender/build_bodies.py), each loaded inline in a lazy chunk of its own (body-files-browser.ts).
  assetsInclude: ["**/*.glb"],
  // The models worker first runs on Install. Late dependency optimization would reload the page mid-download.
  // KTX2Loader finds its Basis transcoder beside itself (new URL with import.meta.url); prebundling would move it away.
  optimizeDeps: { include: ["@huggingface/transformers", "@mlc-ai/web-llm"], exclude: ["three/examples/jsm/loaders/KTX2Loader.js"] },
  resolve: {
    alias: [{ find: /^@noopolis\/model$/, replacement: path.join(model, "src/index.ts") }],
    // Transformers.js loads ONNX Runtime's 27 MB WebAssembly from its pinned CDN path when a browser model first
    // runs, instead of the build copying it beside the page (scripts/local-engines.ts).
    conditions: [...defaultClientConditions, "onnxruntime-web-use-extern-wasm"],
  },
  plugins: [
    react(),
    appShell(),
    cityMaps(),
    marketplace(),
    generatedFiles(),
    retryDynamicImports(),
    staticPages(),
  ],
  // The session compile worker is a module worker; the offline file inlines it as a blob (vite-static.ts). The browser
  // model engines get chunks of their own, which the offline file loads from jsDelivr instead (ENGINE_CHUNKS).
  worker: {
    format: "es",
    plugins: () => [{
      name: "noopolis-worker-narrow-barrel",
      enforce: "pre",
      // society-wallets.ts reads only IndexedDB holdings helpers from the live barrel; resolving straight to
      // session-holdings.ts keeps mind-session-worker from transforming the full live barrel and spawning
      // recursive compile/record worker builds inside itself.
      resolveId(source, importer) {
        if (source.endsWith("/simulation/live/index.ts") && importer?.endsWith("/scripts/society-wallets.ts"))
          return path.resolve(path.dirname(importer), "../src/simulation/live/session-holdings.ts");
        if (source.endsWith("/worlds/contract/index.ts") && importer && /(?:branch-arm|local-models|mind-session|session-compile|session-record)-worker\.ts$/.test(importer))
          return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "src/worlds/core/load-retry.ts");
      },
    }, retryDynamicImports()],
    rollupOptions: {
      treeshake: { moduleSideEffects: actsOnLoad },
      output: {
        manualChunks: (id: string) => (id.includes("/@mlc-ai/web-llm/") ? "engine-webllm"
          : /\/(@huggingface\/transformers|onnxruntime-(web|common))\//.test(id) ? "engine-transformers" : undefined),
      },
    },
  },
  build: {
    target: "es2022",
    // The lazy Basis chunk must also work in the single-file offline build without fetching siblings.
    assetsInlineLimit: file => /\/libs\/basis\/basis_transcoder\.(js|wasm)$|\.ktx2$/.test(file) ? true : undefined,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { treeshake: { moduleSideEffects: actsOnLoad } },
  },
  server: {
    host: "127.0.0.1", port: 55520, strictPort: true, cors: false,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/{.local,.noopolis,.runtime,.spawn,.spawn-dev,.sim}/**"] },
  },
  preview: { host: "127.0.0.1" },
});
