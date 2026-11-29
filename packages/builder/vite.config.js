import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { marketplace } from "./scripts/vite-marketplace.js";
import { staticPages } from "./scripts/vite-static.js";
import { buildFilter } from "./scripts/build-filter.js";
import { buildHarness } from "./scripts/build-harness.js";
import { buildProjectChecks } from "./scripts/build-project-checks.js";
import { folderApi, resolveFolder } from "../noopolis/server/server.js";

function developmentFolder(folder) {
  return {
    name: "noopolis-development-folder",
    apply: "serve",
    async configureServer(server) {
      const root = await resolveFolder(folder);
      server.middlewares.use(folderApi(root));
    },
    transformIndexHtml() {
      return [{ tag: "meta", attrs: { name: "noopolis-folder", content: "connected" }, injectTo: "head" }];
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    marketplace(),
    process.env.NOOPOLIS_FOLDER && developmentFolder(process.env.NOOPOLIS_FOLDER),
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
