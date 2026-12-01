import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { marketplace } from "./scripts/vite-marketplace.ts";
import { offlineOutput, staticPages } from "./scripts/vite-static.ts";
import { appShell } from "./scripts/vite-shell.ts";
import { buildProjectChecks } from "./scripts/build-project-checks.ts";

// The editor builds from the model's TypeScript source, so a workspace build never bundles a stale dist/.
const model = path.dirname(createRequire(import.meta.url).resolve("@noopolis/model/package.json"));

// The CLI's `pnpm start <folder>` adds the folder API plugin; this config knows nothing of it.
export default defineConfig({
  base: "./",
  resolve: { alias: [{ find: /^@noopolis\/model$/, replacement: path.join(model, "src/index.ts") }] },
  plugins: [
    react(),
    appShell(),
    marketplace(),
    { name: "noopolis-export-tools", apply: "build", buildStart: async () => { await buildProjectChecks(); } },
    staticPages(),
  ],
  // The session compile worker is a module worker; the offline file inlines it as a blob (vite-static.ts).
  worker: { format: "es" },
  build: {
    target: "es2022",
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: { output: [{}, offlineOutput] },
  },
  server: {
    host: "127.0.0.1", port: 55520, strictPort: true, cors: false,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/{.local,.noopolis,.runtime,.spawn,.spawn-dev,.sim}/**"] },
  },
  preview: { host: "127.0.0.1" },
});
