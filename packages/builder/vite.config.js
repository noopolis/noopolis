import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { marketplace } from "./scripts/vite-marketplace.js";
import { staticPages } from "./scripts/vite-static.js";
import { buildFilter } from "./scripts/build-filter.js";
import { buildHarness } from "./scripts/build-harness.js";
import { buildProjectChecks } from "./scripts/build-project-checks.js";

// The CLI's `npm start -- <folder>` adds the folder API plugin; this config knows nothing of it.
export default defineConfig({
  base: "./",
  plugins: [
    react(),
    marketplace(),
    { name: "noopolis-export-tools", apply: "build", buildStart: () => Promise.all([buildFilter(), buildHarness(), buildProjectChecks()]) },
    staticPages(),
  ],
  build: {
    target: "es2022",
    cssCodeSplit: false,
    modulePreload: false,
  },
  server: {
    host: "127.0.0.1", port: 55520, strictPort: true, cors: false,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/{.local,.noopolis,.runtime,.spawn,.spawn-dev,.sim}/**"] },
  },
  preview: { host: "127.0.0.1" },
});
