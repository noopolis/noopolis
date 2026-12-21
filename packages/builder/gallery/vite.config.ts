import { mergeConfig, type PluginOption } from "vite";
import app from "../vite.config.ts";

// The sample page: `pnpm --filter @noopolis/builder gallery`. A development tool only; nothing here ships.
// It resolves modules exactly as the app does (aliases, registry, generated files), without the app's page shell.
const pagePlugins = new Set(["noopolis-app-shell", "noopolis-static-entries"]);
const named = (plugin: PluginOption): boolean =>
  !(plugin && typeof plugin === "object" && "name" in plugin && pagePlugins.has(plugin.name));

export default mergeConfig({ ...app, plugins: (app.plugins ?? []).filter(named) }, {
  root: import.meta.dirname,
  // Its own dependency cache: sharing the app's would overwrite the dev server's optimized modules and break it.
  cacheDir: "../node_modules/.vite-gallery",
  server: { host: "localhost", port: 5191, strictPort: true },
});
