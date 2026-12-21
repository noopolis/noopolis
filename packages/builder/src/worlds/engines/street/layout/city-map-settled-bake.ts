// What settling a city's baked map changes, worked out afresh: the map decoded unsettled against the same map settled
// here. scripts/city-map-settle.ts keeps it in the city's settled.json; city-map-settled.test.ts checks the kept one
// still matches.
import { cityMapFiles } from "#city-maps";
import type { MapBuilding } from "./city-map-buildings.ts";
import { decodeCityMap, liftPlatformCanopies } from "./city-map-data.ts";
import { COVER_KINDS, type CityMapFile } from "./city-map-format.ts";
import { settledChanges, type BuildingSnapshot, type CityMapFiles, type SettledBuilding, type SettledMap } from "./city-map-settled.ts";

const PLATFORM_KIND = COVER_KINDS.indexOf("platform");

// Keeps only platform polygons from cover, which liftPlatformCanopies checks against floating station roofs.
function platformCover(cover: CityMapFile["cover"]): CityMapFile["cover"] {
  const kind: number[] = [], name: number[] = [], rings: number[] = [];
  for (let i = 0, at = 0; at < cover.rings.length; i++) {
    const start = at;
    const ringCount = cover.rings[at++] ?? 0;
    for (let r = 0; r < ringCount; r++) at += 1 + 2 * (cover.rings[at] ?? 0);
    if (cover.kind[i] === PLATFORM_KIND) {
      kind.push(PLATFORM_KIND);
      name.push(cover.name[i] ?? -1);
      for (let k = start; k < at; k++) rings.push(cover.rings[k]!);
    }
  }
  return { kind, name, rings };
}

/** Strips layers that settling never reads (water, ways, rails, trees, non-platform cover, terrain and horizon). */
export function settlementMapFile(file: CityMapFile): CityMapFile {
  return {
    version: file.version, attribution: file.attribution, unit: file.unit, origin: file.origin,
    outline: [], bounds: file.bounds, names: file.names, buildings: file.buildings,
    ...(file.bridges?.hidden.length && { bridges: { ways: {}, piers: {}, hidden: file.bridges.hidden } }),
    water: { rings: [] }, cover: platformCover(file.cover), canals: { name: [], points: [] },
    ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
    rails: { kind: [], flags: [], points: [] }, trees: [], stops: { kind: [], name: [], points: [] },
    furniture: { kind: [], points: [] }, barriers: { kind: [], points: [] },
  };
}

export function cityMapSettlement(id: string, files: CityMapFiles | undefined = cityMapFiles(id)): SettledMap {
  if (!files) throw new Error("No baked map for " + id);
  const map = settlementMapFile(files.map);
  const before: BuildingSnapshot[] = [];
  const canopyCandidates: MapBuilding[] = [];
  const settled = decodeCityMap(id, { map, settled: files.settled }, "here", (buildings) => {
    for (const b of buildings) {
      before.push({
        rings: b.rings, box: b.box, centre: b.centre, base: b.base,
        hidden: b.hidden, outline: b.outline, parts: b.parts, partOf: b.partOf,
      });
      if (!b.outline && !b.hidden && !b.shed && b.use === "works" && b.base > 0 && b.top - b.base <= 0.6) {
        canopyCandidates.push({ ...b });
      }
    }
  });
  for (const index of map.bridges?.hidden ?? []) {
    if (before[index]) before[index]!.hidden = true;
  }
  if (canopyCandidates.length && settled.cover.length) {
    for (const c of canopyCandidates) if (before[c.index]?.hidden) c.hidden = true;
    liftPlatformCanopies(canopyCandidates, settled.cover);
    for (const c of canopyCandidates) if (before[c.index]) before[c.index]!.base = c.base;
  }
  return settledChanges(before, settled.buildings, files.map.buildings.rings.length);
}

/** The changes to buildings `from` up to `to`, as that page counts them; a reference outside it is left unchanged. */
export function pageChanges(changes: readonly SettledBuilding[], from: number, to: number): SettledBuilding[] {
  const own = (index: number): boolean => index >= from && index < to;
  return changes.filter((change) => own(change.index)).flatMap((change): SettledBuilding[] => {
    const out: SettledBuilding = { ...change, index: change.index - from };
    if (typeof change.partOf === "number") {
      if (own(change.partOf)) out.partOf = change.partOf - from;
      else delete out.partOf;
    }
    if (Array.isArray(change.parts)) out.parts = change.parts.filter(own).map((part) => part - from);
    return Object.keys(out).length > 1 ? [out] : [];
  });
}
