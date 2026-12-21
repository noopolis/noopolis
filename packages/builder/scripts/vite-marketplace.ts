import path from "node:path";
import type { Plugin } from "vite";
import { isLibraryFile, registryPicks, type RegistryEntry } from "@noopolis/model";
import { officialLibraryFiles, type OrganizationExample } from "./official-library.ts";

const moduleId = "#registry";
const virtualId = "\0noopolis-marketplace";
// Our picks alone, for the home page (scripts/marketplace-picks.js in Node).
const picksId = "#picks";
const picksVirtualId = "\0noopolis-picks";

export function marketplace(): Plugin {
  let catalog: { organizationExamples: OrganizationExample[]; marketplaceRepository: string | null } | undefined;
  let registry: { registryEntries: RegistryEntry[]; registryProjects: unknown } | undefined;
  let directory = "", files: Map<string, string> | null = null;
  async function examples(): Promise<Map<string, string>> {
    if (!files) {
      // Loaded here rather than with the config: it reads the generated files, which generatedFiles() writes first.
      const { loadOrganizations, loadRegistry, marketplaceRepository } = await import("./marketplace-source.js");
      const organizationExamples: OrganizationExample[] = await loadOrganizations(directory);
      catalog = { organizationExamples, marketplaceRepository };
      const { entries, projects } = await loadRegistry(directory);
      registry = { registryEntries: entries, registryProjects: projects };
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
      return id === moduleId ? virtualId : id === picksId ? picksVirtualId : undefined;
    },
    async load(id) {
      if (id === picksVirtualId) {
        await examples();
        return "export const ourPicks=" + JSON.stringify(registryPicks(registry?.registryEntries ?? []));
      }
      if (id !== virtualId) return;
      await examples();
      return Object.entries({ ...catalog, ...registry }).map(([key, value]) => "export const " + key + "=" + JSON.stringify(value)).join(";\n");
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
        // Registry data feeds the Library; the generated registry.json does not.
        const rel = path.relative(directory, file);
        if (rel.startsWith("..") || rel === "registry.json") return;
        files = null;
        for (const id of [virtualId, picksVirtualId]) {
          const module = server.moduleGraph.getModuleById(id);
          if (module) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: "full-reload" });
      });
    },
    async generateBundle() {
      for (const [fileName, source] of await examples()) this.emitFile({ type: "asset", fileName, source });
      this.emitFile({ type: "asset", fileName: "marketplace.json", source: JSON.stringify(catalog) });
    },
  };
}
