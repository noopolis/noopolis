// Pompeii's baked map and settlement, as one module: Node loads it at once, browsers as a chunk.
import houses from "@noopolis/registry/cities/pompeii/house-plots.json" with { type: "json" };
import map from "@noopolis/registry/cities/pompeii/map.json" with { type: "json" };
import settled from "@noopolis/registry/cities/pompeii/settled.json" with { type: "json" };
import { pointInRing } from "../../../shared/layout/index.ts";
import { eachRingGroup, type CityMapFile } from "./city-map-format.ts";
import { boxOf } from "./city-map-plane.ts";
import type { CityMapFiles, SettledMap } from "./city-map-settled.ts";
import { patchPompeiiAmphitheatreMap } from "./pompeii-amphitheatre-ways.ts";

type HousePlots = NonNullable<CityMapFiles["houses"]>;
type HouseRow = HousePlots[string];

// Bridges refined map.json parcel box keys to existing house-plots.json records until the combined rebake.
function boxIoU(a: readonly [number, number, number, number], b: readonly [number, number, number, number]): number {
  const ix = Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
  const iz = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]));
  const inter = ix * iz;
  if (inter <= 0) return 0;
  const ua = (a[1] - a[0]) * (a[3] - a[2]) + (b[1] - b[0]) * (b[3] - b[2]) - inter;
  return ua > 0 ? inter / ua : 0;
}

function aliasHousePlots(rawHouses: HousePlots, mapFile: CityMapFile): HousePlots {
  const out: Record<string, HouseRow> = { ...rawHouses };
  const used = new Set<string>();
  const unmatched: { key: string; box: [number, number, number, number]; outer: [number, number][] }[] = [];
  for (const rings of eachRingGroup(mapFile.buildings.rings)) {
    const outer = rings[0];
    if (!outer || outer.length < 3) continue;
    const box = boxOf(outer);
    const key = box.join();
    if (out[key]) used.add(key);
    else unmatched.push({ key, box, outer });
  }
  const unused = Object.entries(rawHouses)
    .filter(([k]) => !used.has(k))
    .map(([k, row]) => ({ key: k, box: k.split(",").map(Number) as [number, number, number, number], row }));
  for (const u of unmatched) {
    let bestIdx = -1, bestScore = 0.5;
    for (let i = 0; i < unused.length; i++) {
      const e = unused[i]!;
      if (used.has(e.key)) continue;
      const score = boxIoU(u.box, e.box);
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) {
      bestIdx = unused.findIndex((e) => !used.has(e.key)
        && e.row.cx >= u.box[0] && e.row.cx <= u.box[1] && e.row.cz >= u.box[2] && e.row.cz <= u.box[3]
        && pointInRing([e.row.cx, e.row.cz], u.outer));
    }
    if (bestIdx >= 0) {
      const match = unused[bestIdx]!;
      used.add(match.key);
      out[u.key] = match.row;
    }
  }
  return out;
}

const mapFile = patchPompeiiAmphitheatreMap(map as CityMapFile);
export const files: CityMapFiles = {
  houses: aliasHousePlots(houses as HousePlots, mapFile),
  map: mapFile,
  settled: settled as SettledMap,
};
