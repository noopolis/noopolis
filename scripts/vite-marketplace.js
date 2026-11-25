import path from "node:path";
import { loadOrganizations, marketplaceRepository } from "./marketplace-source.js";

const moduleId = "#marketplace-organizations";
const virtualId = "\0noopolis-marketplace";

export function marketplace() {
  let catalog;
  let directory;
  return {
    name: "noopolis-marketplace",
    enforce: "pre",
    configResolved(config) {
      directory = path.join(config.root, "marketplace/organizations");
    },
    resolveId(id) {
      if (id === moduleId) return virtualId;
    },
    async load(id) {
      if (id !== virtualId) return;
      const organizationExamples = await loadOrganizations(path.resolve(directory, "../.."));
      catalog = { organizationExamples, marketplaceRepository };
      return Object.entries(catalog).map(([key, value]) => "export const " + key + "=" + JSON.stringify(value)).join(";\n");
    },
    configureServer(server) {
      server.watcher.add(directory);
      server.watcher.on("all", (_event, file) => {
        if (!file.startsWith(directory + path.sep)) return;
        const module = server.moduleGraph.getModuleById(virtualId);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: "full-reload" });
      });
    },
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "marketplace.json", source: JSON.stringify(catalog) });
    },
  };
}
