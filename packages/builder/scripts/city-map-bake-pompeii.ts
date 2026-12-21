// Bakes Pompeii (AD 79) from local PBMP / P-LOD (CC BY) and OpenStreetMap (ODbL) extracts into:
//   packages/registry/cities/pompeii/{areas.geo.json,city.json,map.json,settled.json}
// Run: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-pompeii.ts
import { mkdir, writeFile } from "node:fs/promises";
import { CITY_UNIT, cityProjection, insideRing } from "@noopolis/model";
import {
  WAY_ONEWAY, WAY_PASSAGE, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT,
  type CoverKind, type FurnitureKind, type WayKind,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { settle } from "./city-map-settle.ts";
import {
  MAIN_ARTERIES, ONEWAY_STREETS, PBMP_LANDMARKS, PEDESTRIAN_STREETS, POMPEII_ORIGIN,
  buildFortificationWalls, buildUnexcavatedInfill, centroid, ensureCCW, hashStr, loadOsmRaw,
  parsePbmpTtl, pbmpUseAndHeight, projectLonLatRing, ringArea2, simplifyRing,
  type BakedBuilding, type BakedWay, type OsmRawElement, type P,
} from "./city-map-bake-pompeii-data.ts";
import {
  OPEN_COVERS, OSM_MONUMENT_SPECS, PBMP_LABEL_OVERRIDES, POMPEII_GATE_SPECS,
  buildGateRing, buildPompeiiAreasGeoJson, clipOsmMonumentsToParcels,
  encodePompeiiMapFile, keepOsmTree, loadOpenHouseGardens, normalizeOsmMonumentRing,
} from "./city-map-bake-pompeii-meta.ts";
import { appendDeferredParcels, emitDeferredParcels } from "./city-map-bake-pompeii-parcels.ts";
import {
  applyAffinePoint, applyAffineRing, applyMeasuredStreetWidths, dropIsolatedWallStubs,
  filterStandingWalls, fitOsmToPlodAffine, makeRingEntry, overlapsAnyPolygon, type RingEntry,
} from "./city-map-bake-pompeii-geo.ts";
import { bakePompeiiTerrainAndHorizon } from "./city-map-bake-pompeii-terrain.ts";
import { appendSuburbanGateWays } from "./city-map-bake-pompeii-ager.ts";
import {
  amphitheatreFootprintFromSpaces, clipCoverClearOfRing, connectAmphitheatreAccess, snapDanglingSteps,
} from "./city-map-bake-pompeii-access.ts";
import { centerWaysInCorridors } from "./city-map-bake-pompeii-ways.ts";
import { connectStreetComponents, filterInfillWays, filterInteriorFootways, pruneOrphanedFootways } from "./city-map-bake-pompeii-footways.ts";
import { wallBlockedByGates } from "./city-map-bake-pompeii-gates.ts";

const pbmpDir = new URL("../../../.local/pompeii-pbmp/", import.meta.url).pathname;
const osmPath = new URL("../../../.local/osm/pompeii/raw.json", import.meta.url).pathname;
const demDir = new URL("../../../.local/dem/pompeii", import.meta.url).pathname;
const outDir = new URL("../../registry/cities/pompeii/", import.meta.url);

const proj = cityProjection(POMPEII_ORIGIN);
const [regions, props, spaces, osm, cityEntities] = await Promise.all([
  parsePbmpTtl(pbmpDir + "region.ttl"),
  parsePbmpTtl(pbmpDir + "property.ttl"),
  parsePbmpTtl(pbmpDir + "space.ttl"),
  loadOsmRaw(osmPath),
  parsePbmpTtl(pbmpDir + "city.ttl"),
]);
const amphRing = amphitheatreFootprintFromSpaces(spaces, proj);

// Fit citywide affine transform registering OSM coordinates onto the P-LOD/PBMP survey frame.
const osmToPlod = fitOsmToPlodAffine(props, osm, proj);
const mapOsmPoint = (p: P): P => applyAffinePoint(osmToPlod, p);
console.log(
  `OSM->P-LOD affine fit: ${osmToPlod.inliers}/${osmToPlod.pairs} Fiorelli pairs, ` +
  `median shift (${osmToPlod.medianShiftM[0].toFixed(2)} m E, ${osmToPlod.medianShiftM[1].toFixed(2)} m N), ` +
  `RMSE ${osmToPlod.rmseM.toFixed(2)} m`,
);

const rawCityLonLat = (cityEntities[0]?.ring ?? []).filter(([lon]) => lon >= 14.4809);
const wallRing = simplifyRing(projectLonLatRing(rawCityLonLat, proj), 0.35);
const wallCenter = centroid(wallRing);
// Grow outline outward by ~8 units (~19 m) to include extramural walls, gates, towers and green apron.
const outline = wallRing.map(([x, z]): P => {
  const dx = x - wallCenter[0], dz = z - wallCenter[1], d = Math.hypot(dx, dz) || 1;
  return [Math.round((x + (dx / d) * 8) * 10) / 10, Math.round((z + (dz / d) * 8) * 10) / 10];
});
const extentLonLat = [...outline, outline[0]!].map(([x, z]): [number, number] => {
  const [lat, lon] = proj.unproject(x, z);
  return [Number(lon.toFixed(6)), Number(lat.toFixed(6))];
});
let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (const [x, z] of outline) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
const bounds: readonly [number, number, number, number] = [Math.floor(minX), Math.ceil(maxX), Math.floor(minZ), Math.ceil(maxZ)];
const inBounds = ([x, z]: P): boolean => x >= bounds[0] && x <= bounds[1] && z >= bounds[2] && z <= bounds[3];

const buildings: BakedBuilding[] = [];
const covers: { kind: CoverKind; name?: string; rings: P[][] }[] = [];
const waters: P[][][] = [];
const ways: BakedWay[] = [];
const trees: P[] = [];
const furniture: { kind: FurnitureKind; at: P }[] = [];

const occupiedBoxes: [number, number, number, number][] = [];
const pushBox = (ring: readonly P[]): void => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (Number.isFinite(x0)) occupiedBoxes.push([x0, x1, z0, z1]);
};

// Extract an OSM way or multipolygon outer ring and register it into the P-LOD frame.
function osmRing(el: OsmRawElement): P[] {
  let nodeIds: number[] = [];
  if (el.type === "way" && el.nodes) nodeIds = el.nodes;
  else if (el.type === "relation" && el.members) {
    const outer = el.members.find((m) => m.role === "outer" && m.type === "way");
    if (outer) nodeIds = osm.ways.get(outer.ref)?.nodes ?? [];
  }
  const lonLats = nodeIds.map((id) => osm.nodes.get(id)).filter((p): p is [number, number] => !!p);
  return simplifyRing(applyAffineRing(osmToPlod, projectLonLatRing(lonLats, proj)), 0.04);
}

const landmarkCenters = new Map<string, [number, number]>();
const recordLandmark = (name: string, ring: readonly P[]): void => {
  const [x, z] = centroid(ring);
  const [lat, lon] = proj.unproject(x, z);
  landmarkCenters.set(name, [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
};

// 1. Key OSM monuments whose polygons are missing from P-LOD (registered into P-LOD frame).
const osmMonumentRings: RingEntry[] = [];
const protectedRings: RingEntry[] = [];
for (const spec of OSM_MONUMENT_SPECS) {
  const el = osm.elements.find((e) => (e.type === "way" || e.type === "relation") && spec.match.test(e.tags?.["name"] ?? ""));
  if (!el) continue;
  const rawRing = osmRing(el);
  if (rawRing.length < 3) continue;
  const ring = normalizeOsmMonumentRing(spec.name, rawRing);
  buildings.push({ rings: [ring], use: spec.use, roof: spec.roof, heightDm: spec.heightDm, baseDm: 0, year: 79, name: spec.name });
  recordLandmark(spec.name, ring);
  pushBox(ring);
  const entry = makeRingEntry(ring);
  osmMonumentRings.push(entry);
  protectedRings.push(entry);
}
const osmMonumentCount = buildings.length;
// The smaller component of r8-i2-p13 fits the middle hall between the two apsidal offices.
{
  const lot = props.find((p) => p.id === "r8-i2-p13");
  const hall = lot?.components.find((part) => part !== lot.ring);
  if (!hall || lot?.components.length !== 2) throw Error("Check P-LOD municipal hall geometry");
  const ring = simplifyRing(projectLonLatRing(hall, proj));
  buildings.push({ rings: [ring], use: "civic", roof: "gabled", heightDm: 105, baseDm: 0, year: 79, name: "Curia of Pompeii" });
  recordLandmark("Curia of Pompeii", ring);
  pushBox(ring);
  protectedRings.push(makeRingEntry(ring));
}

// 2. P-LOD / PBMP properties (surveyed AD 79 parcels) and open civic covers / market gardens.
const parcelRings: RingEntry[] = [];
const solidParcelRings: RingEntry[] = [];
const propIdsByIndex = new Map<number, string>();
for (const p of props) {
  const ring = simplifyRing(projectLonLatRing(p.ring, proj), 0.04);
  // Keep small attested parcels down to ~4.6 m2 (e.g. VII.4.42 at 6.97 m2) while filtering sub-4 m2 slivers.
  if (ring.length < 3 || Math.abs(ringArea2(ring)) < 0.8) continue;
  if (!insideRing(centroid(ring), outline)) continue;
  const open = OPEN_COVERS[p.id];
  if (open) {
    covers.push({ kind: open.kind, name: open.name, rings: [ring] });
    pushBox(ring);
    if (open.kind === "garden") {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let gx = x0 + 3; gx < x1 - 2; gx += 6.5) {
        for (let gz = z0 + 3; gz < z1 - 2; gz += 6.5) {
          if (insideRing([gx, gz], ring)) trees.push([gx, gz]);
        }
      }
    }
    // Emit Triangular Forum (r8-i7-p30) as both its open piazza cover and its colonnaded temple landmark;
    // keep the Forum plaza (r7-i8-p1) open without a covering building shell.
    if (p.id !== "r8-i7-p30") continue;
  }
  if (/^market garden/i.test(p.desc) && p.areaSqm > 600) {
    covers.push({ kind: "garden", rings: [ring] });
    pushBox(ring);
    continue;
  }
  const lm = PBMP_LANDMARKS[p.id];
  if (!lm && overlapsAnyPolygon(ring, osmMonumentRings, 0.15, 0.25)) continue;
  const spec = lm ?? pbmpUseAndHeight(p);
  const name = PBMP_LABEL_OVERRIDES[p.id] ?? lm?.name ?? (p.title.length > 3 && p.areaSqm > 260 ? p.title : undefined);
  const outRing = p.id === "r2-i6-p1" && amphRing ? amphRing : ring;
  propIdsByIndex.set(buildings.length, p.id);
  buildings.push({ rings: [outRing], use: spec.use, roof: spec.roof, heightDm: spec.heightDm, baseDm: 0, year: 79, ...(name && { name }) });
  if (lm) recordLandmark(lm.name, outRing);
  pushBox(ring);
  const entry = makeRingEntry(outRing);
  parcelRings.push(entry);
  if (p.id !== "r8-i7-p30" && p.id !== "r2-i6-p1") solidParcelRings.push(entry);
  protectedRings.push(makeRingEntry(ring));
  // r6-i16-p15 (Casa dell'Ara Massima, ~190 m2) carries a stray VI.17.15 polygon as p.ring; emit its real parcel too.
  if (p.id === "r6-i16-p15" && p.components.length === 2) {
    const ara = p.components.find((part) => part !== p.ring);
    const araRing = ara ? simplifyRing(projectLonLatRing(ara, proj), 0.04) : [];
    if (araRing.length >= 3) {
      propIdsByIndex.set(buildings.length, p.id);
      buildings.push({ rings: [araRing], use: spec.use, roof: spec.roof, heightDm: spec.heightDm, baseDm: 0, year: 79, name: p.title || "Casa dell'Ara Massima" });
      pushBox(araRing);
      const araEntry = makeRingEntry(araRing);
      parcelRings.push(araEntry); solidParcelRings.push(araEntry); protectedRings.push(araEntry);
    }
  }
}
// Mensa Ponderaria and space-only shops: registered now, appended last so no building index moves.
const deferredParcels = emitDeferredParcels(spaces, proj, buildings, { parcel: parcelRings, solid: solidParcelRings, protect: protectedRings });
const clippedMonuments = clipOsmMonumentsToParcels(buildings, osmMonumentCount, solidParcelRings, osmMonumentRings, protectedRings, recordLandmark);
if (clippedMonuments) console.log(`OSM monuments clipped clear of surveyed P-LOD parcels: ${clippedMonuments}`);

// 3. Palaestra Grande Natatio swimming pool as water + plane trees (Stabian Baths natatio is drawn at P-LOD space-d).
for (const el of osm.elements) {
  if (el.type === "way" && /^Natatio$/i.test(el.tags?.["name"] ?? "")) {
    const ring = osmRing(el);
    if (ring.length >= 3) {
      waters.push([ring]);
      const [nx, nz] = centroid(ring);
      for (let k = -4; k <= 4; k++) {
        for (const side of [-1, 1]) trees.push([nx + k * 4.2 + side * 0.4, nz + side * 12.5]);
      }
    }
  }
}
{
  const [ax, az] = proj.point([40.7512, 14.4950]);
  const rawPiazzale = ensureCCW([[ax - 16, az - 18], [ax + 12, az - 18], [ax + 12, az + 18], [ax - 16, az + 18]]);
  covers.push({ kind: "square", name: "Piazzale dell'Anfiteatro", rings: [amphRing ? clipCoverClearOfRing(rawPiazzale, amphRing) : rawPiazzale] });
}

// 4. Seven arched city gates, standing fortification towers, and standing wall curtains.
const gatePoints: P[] = [];
for (const g of POMPEII_GATE_SPECS) {
  const pt: P = g.centre ? [g.centre[0], g.centre[1]] : mapOsmPoint(proj.point([g.lat, g.lon]));
  gatePoints.push(pt);
  const ring = buildGateRing(g, pt);
  buildings.push({ rings: [ring], use: "civic", roof: "flat", heightDm: 102, baseDm: 0, year: 79, name: g.name });
  recordLandmark(g.name, ring);
  pushBox(ring);
  protectedRings.push(makeRingEntry(ring));
}

const towerCentres: P[] = [];
for (const el of osm.elements) {
  if (el.type === "way" && /^Torre /i.test(el.tags?.["name"] ?? "")) {
    const ring = osmRing(el);
    if (ring.length < 3 || !insideRing(centroid(ring), outline)) continue;
    // Skip towers overbuilt by AD 79 terrace houses (Torre I under Casa a tre piani VIII.2.39).
    if (overlapsAnyPolygon(ring, parcelRings, 0.15, 0)) continue;
    towerCentres.push(centroid(ring));
    buildings.push({ rings: [ring], use: "ruin", roof: "flat", heightDm: 124, baseDm: 0, year: 79, name: el.tags!["name"]! });
    pushBox(ring);
    protectedRings.push(makeRingEntry(ring));
  }
}

// Emit fortification wall curtains only where standing clear of attested AD 79 overbuilt terrace parcels
// and excluding city.ttl's modern park entrance ramp finger west of Porta Marina.
const portaMarina = gatePoints[0]!;
const rawWallSegments = buildFortificationWalls(wallRing, gatePoints, towerCentres).filter((seg) => {
  const [wx, wz] = centroid(seg.rings[0]!);
  if (wx < portaMarina[0] - 1.5 && wz > portaMarina[1] - 10) return false;
  return !wallBlockedByGates(seg.rings[0]!, POMPEII_GATE_SPECS);
});
const wallSegments = dropIsolatedWallStubs(filterStandingWalls(rawWallSegments, protectedRings));
for (const w of wallSegments) {
  buildings.push(w);
  pushBox(w.rings[0]!);
}
console.log(`Fortification walls: kept ${wallSegments.length}/${rawWallSegments.length} segments clear of attested parcels`);

// 5. Ancient street network from OSM (registered to P-LOD) + interior footway cleanup + corridor centering + measured widths.
const EXCLUDE_STREET = /Autostrada|Plinio|Minutella|Ravallese|Pironti|Segni|D'Acquisto|Mazzini|Roma|Giuliana|Curato|Ginestre|Misteri|Bartolomeo|Esedra|Nolana II|fuori le mura|picnic/i;
let viaMarinaWestEnd: P | undefined;
for (const el of osm.elements) {
  if (el.type !== "way" || !el.tags?.["highway"] || !el.nodes || el.nodes.length < 2) continue;
  if (el.tags["area"] === "yes") continue;
  const hw = el.tags["highway"], name = el.tags["name"];
  if (name && EXCLUDE_STREET.test(name)) continue;
  if (["motorway", "motorway_link", "primary", "secondary", "tertiary", "residential", "unclassified", "cycleway"].includes(hw)) continue;
  const pts = el.nodes
    .map((id) => osm.nodes.get(id))
    .filter((p): p is [number, number] => !!p)
    .map(([lon, lat]) => mapOsmPoint(proj.point([lat, lon])));
  const isViaMarina = name === "Via Marina";
  const kept: P[] = [];
  const flush = (): void => {
    if (kept.length >= 2) {
      let kind: WayKind = "footway", widthDm = 28, flags = 0;
      if (name && PEDESTRIAN_STREETS.has(name)) { kind = "pedestrian"; widthDm = 42; }
      else if (name && MAIN_ARTERIES.has(name)) {
        const mid = kept[Math.floor(kept.length / 2)]!;
        const forumApproach = name === "Via dell'Abbondanza" && mid[0] < -118;
        kind = forumApproach ? "pedestrian" : "main";
        widthDm = forumApproach ? 48 : 54;
        flags = forumApproach ? 0 : WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT;
      } else if (name && (/^(Via|Vicolo)\b/i.test(name))) {
        kind = "street"; widthDm = 36;
        flags = WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT | (ONEWAY_STREETS.has(name) ? WAY_ONEWAY : 0);
      } else if (hw === "steps") { kind = "steps"; widthDm = 24; }
      else if (hw === "pedestrian") { kind = "pedestrian"; widthDm = 32; }
      else { kind = "footway"; widthDm = 22; }
      if (el.tags?.["covered"] === "yes" || el.tags?.["tunnel"] === "building_passage") flags |= WAY_PASSAGE;
      ways.push({ kind, flags, layer: 0, ...(name && { name }), widthDm, lanes: kind === "main" ? 2 : 1, points: [...kept] });
      if (isViaMarina) {
        const west = kept[0]![0] <= kept.at(-1)![0] ? kept[0]! : kept.at(-1)!;
        if (!viaMarinaWestEnd || west[0] < viaMarinaWestEnd[0]) viaMarinaWestEnd = west;
      }
    }
    kept.length = 0;
  };
  for (const pt of pts) {
    if (isViaMarina ? inBounds(pt) : insideRing(pt, outline)) kept.push(pt);
    else flush();
  }
  flush();
}
const corridorSummary = centerWaysInCorridors(ways, ways.length, [...parcelRings, ...osmMonumentRings]);
console.log(`Corridor centering: adjusted ${corridorSummary.adjustedWays} ways (${corridorSummary.movedVertices} vertices, ${corridorSummary.movedJunctions} junctions)`);
const widthSummary = applyMeasuredStreetWidths(ways, ways.length, parcelRings);
console.log(`Street widths: ${widthSummary.measuredWayCount} ways measured from P-LOD (${widthSummary.measuredStreetNames.length} named streets), ${widthSummary.defaultWayCount} class-default (${widthSummary.defaultStreetNames.length} named: ${widthSummary.defaultStreetNames.join(", ")})`);

// 6. Unexcavated insula infill in Regiones III, IV, V and northern IX (kept clear of registered OSM streets).
const infillExclude: [number, number, number, number][] = [...occupiedBoxes];
for (const w of ways) {
  if (w.kind !== "main" && w.kind !== "street" && w.kind !== "pedestrian") continue;
  for (let i = 1; i < w.points.length; i++) {
    const a = w.points[i - 1]!, b = w.points[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / 2));
    for (let k = 0; k <= n; k++) {
      const px = a[0] + ((b[0] - a[0]) * k) / n, pz = a[1] + ((b[1] - a[1]) * k) / n;
      infillExclude.push([px - 1.4, px + 1.4, pz - 1.4, pz + 1.4]);
    }
  }
}
const unexcavatedRings = regions
  .filter((r) => ["r3", "r4", "r5", "r9"].includes(r.id))
  .map((r) => simplifyRing(projectLonLatRing(r.ring, proj), 0.3));
const infill = buildUnexcavatedInfill(wallRing, infillExclude, unexcavatedRings);
for (const b of infill.buildings) buildings.push(b);
const footwayBlockers = [
  ...solidParcelRings, ...osmMonumentRings,
  ...wallSegments.map((s) => makeRingEntry(s.rings[0]!)),
  ...infill.buildings.map((b) => makeRingEntry(b.rings[0]!)),
];
const footwaySummary = filterInteriorFootways(ways, footwayBlockers);
const amphAccess = connectAmphitheatreAccess(ways);
const snappedSteps = snapDanglingSteps(ways, 8.0, footwayBlockers);
const pruneSummary = pruneOrphanedFootways(ways, footwaySummary.clippedKeys);
console.log(`Interior footways: dropped ${footwaySummary.dropped}, kept ${footwaySummary.kept}, pruned ${pruneSummary.prunedStubs} stubs/${pruneSummary.prunedIslands} islands; amph rim=${amphAccess.rimClosed} west=${amphAccess.westPassageAdded}; snapped steps=${snappedSteps}`);
for (const g of infill.gardens) {
  covers.push({ kind: "garden", rings: [g] });
  const c = centroid(g);
  trees.push(c, [c[0] + 1.8, c[1] - 1.4]);
}
for (const w of filterInfillWays(infill.ways, [...solidParcelRings, ...osmMonumentRings])) ways.push(w);

// Pedestrian crossings across the Forum plaza so every Forum landmark connects directly.
const fS = proj.point([40.74892, 14.48495]), fM = proj.point([40.74942, 14.48476]), fN = proj.point([40.74985, 14.48458]), fW = proj.point([40.74938, 14.48445]), fE = proj.point([40.74946, 14.48512]);
ways.push(
  { kind: "pedestrian", flags: 0, layer: 0, name: "Forum of Pompeii", widthDm: 46, lanes: 1, points: [fS, fM, fN] },
  { kind: "pedestrian", flags: 0, layer: 0, name: "Forum of Pompeii", widthDm: 40, lanes: 1, points: [fW, fM, fE] },
);

// 7. Trees (kept clear of roofed buildings and rooms), stepping-stone crossings and street lights.
const openHouseGardens = await loadOpenHouseGardens(buildings, propIdsByIndex, new URL("house-plots.json", outDir));
for (const el of osm.elements) {
  if (el.type !== "node" || el.lon === undefined || el.lat === undefined) continue;
  const pt = mapOsmPoint(proj.point([el.lat, el.lon]));
  if (!insideRing(pt, outline)) continue;
  if (el.tags?.["natural"] === "tree" && keepOsmTree(pt, footwayBlockers, openHouseGardens)) trees.push(pt);
  if (el.tags?.["highway"] === "crossing") furniture.push({ kind: "crossing", at: pt });
}
for (const w of ways) {
  if (w.kind !== "main" && w.kind !== "street") continue;
  const seed = hashStr(w.name ?? String(w.points[0]?.[0]));
  for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i]!, b = w.points[i + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 3) continue;
    const mid: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if ((w.kind === "main" && len > 4) || (w.kind === "street" && len > 6 && (seed + i) % 2 === 0)) furniture.push({ kind: "crossing", at: mid });
    if ((seed + i) % 2 === 0) {
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const side = (i % 2 === 0 ? 1 : -1) * (w.widthDm / 20 / CITY_UNIT + 0.84);
      const lx = mid[0] - dz * side, lz = mid[1] + dx * side;
      if (!occupiedBoxes.some(([x0, x1, z0, z1]) => lx >= x0 - 0.12 && lx <= x1 + 0.12 && lz >= z0 - 0.12 && lz <= z1 + 0.12)) {
        furniture.push({ kind: "lamp", at: [lx, lz] });
      }
    }
  }
}

// 8. Encode CityMapFile (version 2).
appendSuburbanGateWays(proj, bounds, (p) => insideRing(p, outline), ways, buildings, trees, mapOsmPoint, viaMarinaWestEnd);
const joinedComponents = connectStreetComponents(ways, footwayBlockers, 10.0);
if (joinedComponents) console.log(`Connected street components: ${joinedComponents} links`);
appendDeferredParcels(deferredParcels, buildings, propIdsByIndex, pushBox, recordLandmark);
const { terrain, horizon } = await bakePompeiiTerrainAndHorizon(demDir, proj, bounds, outline);
const file = encodePompeiiMapFile({
  attribution: "Map data © OpenStreetMap contributors (ODbL); Pompeii GIS: PBMP / P-LOD (CC BY, urn:p-lod:id:pompeii); Gazetteer: Pleiades (CC-BY 3.0); Elevation: TINITALY 1.1 (Tarquini et al. 2023, CC BY 4.0, https://doi.org/10.13127/tinitaly/1.1), AWS Terrain Tiles (Terrarium: Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers; global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey); Paintings atlas (ancient-paintings.ktx2, CC BY-SA 3.0): Achilles and Briseis by Sailko, CC BY-SA 3.0 (https://commons.wikimedia.org/wiki/File:Achille_costretto_a_cedere_briseide_a_ad_agamennone,_9105,_01.JPG; https://creativecommons.org/licenses/by-sa/3.0/; changes: crop, KTX2 layer 12)",
  outline, bounds, buildings, waters, covers, ways, trees, furniture, terrain, horizon,
});

// 9. Write areas.geo.json and map.json (city.json is hand-maintained beside them).
const areasGeoJson = buildPompeiiAreasGeoJson(extentLonLat, regions, landmarkCenters);
await mkdir(outDir, { recursive: true });
await writeFile(new URL("areas.geo.json", outDir), JSON.stringify(areasGeoJson, null, 2) + "\n");
await writeFile(new URL("map.json", outDir), JSON.stringify(file) + "\n");
console.log(`Pompeii map baked: ${buildings.length} buildings, ${ways.length} ways, ${covers.length} covers, ${waters.length} water, ${trees.length} trees, ${furniture.length} furniture, ${landmarkCenters.size} landmarks`);
await settle("pompeii");
