import { copyFile, mkdir, readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { cityFiles, isCityFile } from "@noopolis/model";

// Serves and copies baked city JSON files (map, settled, transit, traffic, roofs, house-plots, overview, pages)
// outside Rollup's module graph so Vite never duplicates ~86 MB of city JSON assets across the app and workers.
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
        if (!route.startsWith("/") || !isCityFile(route.slice(1))) return next();
        const file = path.join(citiesDir, route.slice("/cities/".length));
        try {
          const picture = /\.(avif|webp)$/.exec(file)?.[1];
          const body = picture ? await readFile(file) : await readFile(file, "utf8");
          res.setHeader("Content-Type", picture ? `image/${picture}` : "application/json");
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
        const present = cityFiles.filter((name) => existsSync(path.join(sourceCity, name)));
        const pagesDir = path.join(sourceCity, "pages");
        const facadesDir = path.join(sourceCity, "facades");
        const streetDir = path.join(sourceCity, "street");
        const roofPhotosDir = path.join(sourceCity, "roof-photos");
        const hasPages = existsSync(pagesDir);
        const hasFacades = existsSync(facadesDir);
        const hasStreet = existsSync(streetDir);
        const hasRoofPhotos = existsSync(roofPhotosDir);
        if (!present.length && !hasPages && !hasFacades && !hasStreet && !hasRoofPhotos) continue;
        const targetCity = path.join(outDir, "cities", id);
        await mkdir(targetCity, { recursive: true });
        await Promise.all(present.map((name) => copyFile(path.join(sourceCity, name), path.join(targetCity, name))));
        if (hasPages) {
          const targetPages = path.join(targetCity, "pages");
          await mkdir(targetPages, { recursive: true });
          const names = (await readdir(pagesDir)).filter((name) => name.endsWith(".json")).sort();
          await Promise.all(names.map((name) => copyFile(path.join(pagesDir, name), path.join(targetPages, name))));
        }
        if (hasFacades) {
          const targetFacades = path.join(targetCity, "facades");
          await mkdir(targetFacades, { recursive: true });
          const names = (await readdir(facadesDir)).filter((name) => /\.(json|avif|webp)$/.test(name)).sort();
          await Promise.all(names.map((name) => copyFile(path.join(facadesDir, name), path.join(targetFacades, name))));
        }
        if (hasStreet) {
          const targetStreet = path.join(targetCity, "street");
          await mkdir(targetStreet, { recursive: true });
          const names = (await readdir(streetDir)).filter((name) => name.endsWith(".json")).sort();
          await Promise.all(names.map((name) => copyFile(path.join(streetDir, name), path.join(targetStreet, name))));
        }
        if (hasRoofPhotos) {
          const targetRoofPhotos = path.join(targetCity, "roof-photos");
          await mkdir(targetRoofPhotos, { recursive: true });
          const names = (await readdir(roofPhotosDir)).filter((name) => /\.(json|webp)$/.test(name)).sort();
          await Promise.all(names.map((name) => copyFile(path.join(roofPhotosDir, name), path.join(targetRoofPhotos, name))));
        }
      }
    },
  };
}
