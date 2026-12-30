// Writes the houses of the town around the measured resort (townPolys in lidar-site.json), in the layout of its roofPolys, and the
// street lamps near it (lamps: x and z in tenths), from the measured map of Doral. Run after extract-doral-lidar.py and build-doral-aerial-wide.py:
//   node --conditions=noopolis-source scripts/city-map-bake-doral-houses.ts
import { readFileSync, writeFileSync } from "node:fs";
import { chooseCityData } from "../src/worlds/engines/street/layout/city-data-choice.ts";
import { cityMap, loadCityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";

const FILES = ["../../registry/cities/doral/lidar-site.json", "../public/doral-scene/lidar-site.json"].map((file) => new URL(file, import.meta.url));
const METRES = 2.4, CX = -158, CZ = 46, HALF = 940, LAMPS = 170;

chooseCityData(true);
await loadCityMap("doral");
const map = cityMap("doral");
for (const file of FILES) {
  const site = JSON.parse(readFileSync(file, "utf8")) as { roofPolys: { idx: number }[]; townPolys?: unknown; lamps?: number[] };
  const measured = new Set(site.roofPolys.map((poly) => poly.idx));
  site.townPolys = map.buildings.flatMap((building) => {
    const idx = building.index, ring = building.rings[0], x = ring?.[0]?.[0] ?? Infinity, z = ring?.[0]?.[1] ?? Infinity;
    if (!ring || building.hidden || building.outline || measured.has(idx) || Math.max(Math.abs(x - CX), Math.abs(z - CZ)) > HALF) return [];
    const eave10 = Math.max(26, Math.round(building.top * METRES * 10));
    return [{ idx, eave10, ridge10: eave10, ring10: ring.flatMap(([a, b]) => [Math.round(a * 10), Math.round(b * 10)]) }];
  });
  site.lamps = map.furniture.flatMap(({ kind, at: [x, z] }) => (kind === "lamp" && Math.max(Math.abs(x - CX), Math.abs(z - CZ)) < LAMPS ? [Math.round(x * 10), Math.round(z * 10)] : []));
  if (!process.argv.includes("--dry")) writeFileSync(file, JSON.stringify(site));
  console.log(file.pathname, (site.townPolys as unknown[]).length, "houses", site.lamps.length / 2, "lamps");
}
