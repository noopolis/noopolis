import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

// Serves and copies baked city JSON files (map, settled, transit, traffic, roofs, house-plots, overview, pages)
// outside Rollup's module graph so Vite never duplicates ~86 MB of city JSON assets across the app and workers.
const CITY_ROUTE = /^\/cities\/([a-z0-9-]+)\/(map|settled|transit|traffic|roofs|house-plots|overview|pages\/[0-9]+-[0-9]+)\.json$/;
const CITY_FILES = ["map.json", "settled.json", "transit.json", "traffic.json", "roofs.json", "house-plots.json", "overview.json"] as const;

export function cityMaps(): Plugin {
  let citiesDir = "", outDir = "";
  return {
    name: "noopolis-city-maps",
    configResolved(config) {
      citiesDir = path.resolve(config.root, "../registry/cities");
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!["GET", "HEAD"].includes(req.method ?? "")) return next();
        const route = (req.url ?? "").split("?")[0] ?? "";
        const match = CITY_ROUTE.exec(route);
        if (!match) return next();
        const file = path.join(citiesDir, match[1]!, match[2]! + ".json");
        try {
          const body = await readFile(file, "utf8");
          res.setHeader("Content-Type", "application/json");
          res.end(req.method === "HEAD" ? undefined : body);
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
    },
    async writeBundle() {
      if (!existsSync(citiesDir) || !outDir) return;
      for (const id of (await readdir(citiesDir)).sort()) {
        const sourceCity = path.join(citiesDir, id);
        const present = CITY_FILES.filter((name) => existsSync(path.join(sourceCity, name)));
        const pagesDir = path.join(sourceCity, "pages");
        const hasPages = existsSync(pagesDir);
        if (!present.length && !hasPages) continue;
        const targetCity = path.join(outDir, "cities", id);
        await mkdir(targetCity, { recursive: true });
        await Promise.all(present.map((name) => copyFile(path.join(sourceCity, name), path.join(targetCity, name))));
        if (!hasPages) continue;
        const targetPages = path.join(targetCity, "pages");
        await mkdir(targetPages, { recursive: true });
        const names = (await readdir(pagesDir)).filter((name) => name.endsWith(".json")).sort();
        await Promise.all(names.map((name) => copyFile(path.join(pagesDir, name), path.join(targetPages, name))));
      }
    },
  };
}
