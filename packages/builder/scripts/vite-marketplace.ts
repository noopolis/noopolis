import path from "node:path";
import type { Plugin } from "vite";
import { isLibraryFile } from "../src/core/index.js";
import { officialLibraryFiles, type OrganizationExample } from "./official-library.ts";
import { loadOrganizations, marketplaceRepository } from "./marketplace-source.js";

const moduleId = "#marketplace-organizations";
const virtualId = "\0noopolis-marketplace";

export function marketplace(): Plugin {
  let catalog: { organizationExamples: OrganizationExample[]; marketplaceRepository: string | null } | undefined;
  let directory = "", files: Map<string, string> | null = null;
  async function examples(): Promise<Map<string, string>> {
    if (!files) {
      const organizationExamples: OrganizationExample[] = await loadOrganizations(directory);
      catalog = { organizationExamples, marketplaceRepository };
      files = officialLibraryFiles(organizationExamples);
    }
    return files;
  }
  return {
    name: "noopolis-marketplace",
    enforce: "pre",
    configResolved(config) {
      directory = path.resolve(config.root, "../registry");
    },
    resolveId(id) {
      return id === moduleId ? virtualId : undefined;
    },
    async load(id) {
      if (id !== virtualId) return;
      await examples();
      return Object.entries(catalog ?? {}).map(([key, value]) => "export const " + key + "=" + JSON.stringify(value)).join(";\n");
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = (req.url ?? "").split("?")[0]?.slice(1) ?? "";
        if (!isLibraryFile(name) || !["GET", "HEAD"].includes(req.method ?? "")) return next();
        try {
          const json = (await examples()).get(name);
          if (!json) { res.statusCode = 404; return res.end(); }
          res.setHeader("Content-Type", "application/json");
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.end(json);
        } catch (error) { next(error); }
      });
      server.watcher.add(directory);
      server.watcher.on("all", (_event, file) => {
        // Only organization sources feed the Library. Generated registry files do not.
        if (!/^org-[^/\\]+[/\\]source[/\\]/.test(path.relative(directory, file))) return;
        files = null;
        const module = server.moduleGraph.getModuleById(virtualId);
        if (module) server.moduleGraph.invalidateModule(module);
        server.ws.send({ type: "full-reload" });
      });
    },
    async generateBundle() {
      for (const [fileName, source] of await examples()) this.emitFile({ type: "asset", fileName, source });
      this.emitFile({ type: "asset", fileName: "marketplace.json", source: JSON.stringify(catalog) });
    },
  };
}
