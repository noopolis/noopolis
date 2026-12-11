// Joins baked pages of a paged city (docs/cities.md, "Paged cities") into one map file, the working map a world is
// laid out on: every list concatenated in page order, with the name and building indices each page refers to shifted
// past the pages before it, and what settling each page changed shifted the same way. Pages hold what their square
// holds, so nothing appears twice.
import { decodeRuns, encodeRun, treeCode, treeCodes, type CityMapFile } from "./city-map-format.ts";
import { TREE_KINDS } from "./city-tree-species.ts";
import type { CityMapFiles, SettledBuilding, SettledMap } from "./city-map-settled.ts";
import type { Point2 } from "./street-path-types.ts";

// Pushes one list onto another without spreading it into arguments (a page holds more numbers than a call takes).
function append<T>(target: T[], source: readonly T[]): void {
  for (const item of source) target.push(item);
}
const shift = (by: number) => (n: number): number => n + by;
const shiftName = (by: number) => (n: number): number => n < 0 ? n : n + by;

function settledShifted(changes: readonly SettledBuilding[], by: number): SettledBuilding[] {
  return changes.map((change) => {
    const out: SettledBuilding = { ...change, index: change.index + by };
    if (typeof change.partOf === "number") out.partOf = change.partOf + by;
    if (Array.isArray(change.parts)) out.parts = change.parts.map(shift(by));
    return out;
  });
}

/** One map file from pages (each a baked map with its settlement), its outline and bounds given. */
export function mergeCityMapFiles(pages: readonly CityMapFiles[], outline: readonly Point2[], bounds: readonly number[]): CityMapFiles {
  const first = pages[0]?.map;
  if (!first) throw Error("No pages to join.");
  const map: CityMapFile = {
    version: first.version, attribution: first.attribution, unit: first.unit, origin: first.origin, outline: [], bounds: [...bounds], names: [],
    buildings: { rings: [], use: [], roof: [], height: [], base: [], year: [], named: [], outline: [], partOf: [] },
    water: { rings: [] }, cover: { kind: [], name: [], rings: [] }, canals: { name: [], points: [] },
    ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
    rails: { kind: [], flags: [], points: [] }, trees: [], stops: { kind: [], name: [], points: [] },
    furniture: { kind: [], points: [] }, barriers: { kind: [], points: [] },
  };
  encodeRun(outline, map.outline);
  const trees: Point2[] = [], furniture: Point2[] = [], changes: SettledBuilding[] = [];
  let buildings = 0;
  if (pages.some(page => page.map.treeSpecies)) map.treeSpecies = { names: [...TREE_KINDS], kind: "", height: "" };
  for (const { map: page, settled } of pages) {
    const names = map.names.length, b = map.buildings, p = page.buildings;
    append(map.names, page.names);
    append(b.rings, p.rings);
    append(b.use, p.use);
    append(b.roof, p.roof);
    append(b.height, p.height);
    append(b.base, p.base);
    append(b.year, p.year);
    for (let i = 0; i + 1 < p.named.length; i += 2) b.named.push(p.named[i]! + buildings, p.named[i + 1]! + names);
    append(b.outline, p.outline.map(shift(buildings)));
    append(b.partOf, p.partOf.map(shift(buildings)));
    append(changes, settledShifted(settled.changes, buildings));
    buildings += p.use.length;
    append(map.water.rings, page.water.rings);
    append(map.cover.kind, page.cover.kind);
    append(map.cover.name, page.cover.name.map(shiftName(names)));
    append(map.cover.rings, page.cover.rings);
    append(map.canals.name, page.canals.name.map(shiftName(names)));
    append(map.canals.points, page.canals.points);
    const w = map.ways, pw = page.ways;
    append(w.kind, pw.kind);
    append(w.flags, pw.flags);
    append(w.layer, pw.layer);
    append(w.name, pw.name.map(shiftName(names)));
    append(w.width, pw.width);
    append(w.lanes, pw.lanes);
    append(w.points, pw.points);
    append(map.rails.kind, page.rails.kind);
    append(map.rails.flags, page.rails.flags);
    append(map.rails.points, page.rails.points);
    append(trees, decodeRuns(page.trees).flat());
    if (map.treeSpecies) {
      const source = page.treeSpecies, count = page.trees[0] ?? 0;
      const indices = source?.names.map(name => map.treeSpecies!.names.indexOf(name));
      const unknown = TREE_KINDS.indexOf("unknown");
      map.treeSpecies.kind += source ? treeCode(treeCodes(source.kind).map(code => {
        const index = indices?.[code] ?? -1;
        return index < 0 ? unknown : index;
      })) : treeCode([unknown]).repeat(count);
      map.treeSpecies.height += source?.height ?? treeCode([0]).repeat(count);
    }
    append(map.stops.kind, page.stops.kind);
    append(map.stops.name, page.stops.name.map(shiftName(names)));
    append(map.stops.points, page.stops.points);
    append(map.furniture.kind, page.furniture.kind);
    append(furniture, decodeRuns(page.furniture.points).flat());
    append(map.barriers.kind, page.barriers.kind);
    append(map.barriers.points, page.barriers.points);
  }
  encodeRun(trees, map.trees);
  encodeRun(furniture, map.furniture.points);
  const settled: SettledMap = { buildings, ringData: map.buildings.rings.length, changes };
  return { map, settled };
}
