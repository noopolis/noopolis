// Bakes Pompeii (AD 79) from local PBMP / P-LOD (CC BY) and OpenStreetMap (ODbL) extracts into:
//   packages/registry/cities/pompeii/{areas.geo.json,city.json,map.json,settled.json}
// Run: node --conditions=noopolis-source packages/builder/scripts/city-map-bake-pompeii.ts
import { mkdir, writeFile } from "node:fs/promises";
import { CITY_UNIT, cityProjection, insideRing } from "@noopolis/model";
import {
  BUILDING_USES, CITY_MAP_VERSION, COVER_KINDS, FURNITURE_KINDS, ROOF_SHAPES, WAY_KINDS,
  WAY_ONEWAY, WAY_PASSAGE, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, encodeRun,
  type CityMapFile, type CoverKind, type FurnitureKind, type WayKind,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { marinaDepth, marinaWidth } from "../src/worlds/engines/street/layout/pompeii-forum-frame.ts";
import { settle } from "./city-map-settle.ts";
import {
  MAIN_ARTERIES, ONEWAY_STREETS, PBMP_LANDMARKS, PEDESTRIAN_STREETS, POMPEII_ORIGIN,
  buildFortificationWalls, buildUnexcavatedInfill, centroid, ensureCCW, hashStr, loadOsmRaw,
  parsePbmpTtl, pbmpUseAndHeight, projectLonLatRing, ringArea2, simplifyRing,
  type BakedBuilding, type BakedWay, type OsmRawElement, type P,
} from "./city-map-bake-pompeii-data.ts";
import {
  OPEN_COVERS, OSM_MONUMENT_SPECS, POMPEII_GATE_SPECS,
  buildPompeiiAreasGeoJson, normalizeOsmMonumentRing,
} from "./city-map-bake-pompeii-meta.ts";
import { bakePompeiiTerrainAndHorizon } from "./city-map-bake-pompeii-terrain.ts";
import { appendSuburbanGateWays } from "./city-map-bake-pompeii-ager.ts";

const pbmpDir = new URL("../../../.local/pompeii-pbmp/", import.meta.url).pathname;
const osmPath = new URL("../../../.local/osm/pompeii/raw.json", import.meta.url).pathname;
const demDir = new URL("../../../.local/dem/pompeii", import.meta.url).pathname;
const outDir = new URL("../../registry/cities/pompeii/", import.meta.url);

const proj = cityProjection(POMPEII_ORIGIN);
const [regions, props, osm] = await Promise.all([
  parsePbmpTtl(pbmpDir + "region.ttl"),
  parsePbmpTtl(pbmpDir + "property.ttl"),
  loadOsmRaw(osmPath),
]);

const cityEntities = await parsePbmpTtl(pbmpDir + "city.ttl");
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

const buildings: BakedBuilding[] = [];
const covers: { kind: CoverKind; name?: string; rings: P[][] }[] = [];
const waters: P[][][] = [];
const ways: BakedWay[] = [];
const trees: P[] = [];
const furniture: { kind: FurnitureKind; at: P }[] = [];

// 1. Open civic spaces & market gardens from PBMP (kept open so citizens walk across them).
// Track occupied bounding boxes so unexcavated infill and extra OSM landmarks never collide.
const occupiedBoxes: [number, number, number, number][] = [];
const pushBox = (ring: readonly P[]): void => {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  if (Number.isFinite(x0)) occupiedBoxes.push([x0, x1, z0, z1]);
};

// Helper: extract an OSM way or multipolygon outer ring as projected scene points.
function osmRing(el: OsmRawElement): P[] {
  let nodeIds: number[] = [];
  if (el.type === "way" && el.nodes) nodeIds = el.nodes;
  else if (el.type === "relation" && el.members) {
    const outer = el.members.find((m) => m.role === "outer" && m.type === "way");
    if (outer) nodeIds = osm.ways.get(outer.ref)?.nodes ?? [];
  }
  const lonLats = nodeIds.map((id) => osm.nodes.get(id)).filter((p): p is [number, number] => !!p);
  return simplifyRing(projectLonLatRing(lonLats, proj), 0.14);
}

// 2. Add key OSM monuments whose polygons are missing from PBMP.
const landmarkCenters = new Map<string, [number, number]>(); // name -> [lon, lat]
const recordLandmark = (name: string, ring: readonly P[]): void => {
  const [x, z] = centroid(ring);
  const [lat, lon] = proj.unproject(x, z);
  landmarkCenters.set(name, [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
};

const osmMonumentBoxes: [number, number, number, number][] = [];
for (const spec of OSM_MONUMENT_SPECS) {
  const el = osm.elements.find((e) => (e.type === "way" || e.type === "relation") && spec.match.test(e.tags?.["name"] ?? ""));
  if (!el) continue;
  const rawRing = osmRing(el);
  if (rawRing.length < 3) continue;
  const ring = normalizeOsmMonumentRing(spec.name, rawRing);
  buildings.push({ rings: [ring], use: spec.use, roof: spec.roof, heightDm: spec.heightDm, baseDm: 0, year: 79, name: spec.name });
  recordLandmark(spec.name, ring);
  pushBox(ring);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  osmMonumentBoxes.push([x0, x1, z0, z1]);
}

// The smaller component of r8-i2-p13 fits the middle hall between the two apsidal offices.
{
  const lot = props.find((p) => p.id === "r8-i2-p13");
  const hall = lot?.components.find((part) => part !== lot.ring);
  if (!hall || lot?.components.length !== 2) throw Error("Check P-LOD municipal hall geometry");
  const ring = simplifyRing(projectLonLatRing(hall, proj));
  buildings.push({ rings: [ring], use: "civic", roof: "gabled", heightDm: 105, baseDm: 0, year: 79, name: "Curia of Pompeii" });
  recordLandmark("Curia of Pompeii", ring);
  pushBox(ring);
}

// 3. Add PBMP properties (1,101 surveyed AD 79 parcels).
const overlapsOsmMonument = (ring: readonly P[]): boolean => {
  const [cx, cz] = centroid(ring);
  return osmMonumentBoxes.some(([x0, x1, z0, z1]) => cx >= x0 - 1 && cx <= x1 + 1 && cz >= z0 - 1 && cz <= z1 + 1);
};

for (const p of props) {
  const ring = simplifyRing(projectLonLatRing(p.ring, proj), 0.14);
  if (ring.length < 3 || Math.abs(ringArea2(ring)) < 1.2) continue;
  if (!insideRing(centroid(ring), outline)) continue;
  const open = OPEN_COVERS[p.id];
  if (open) {
    covers.push({ kind: open.kind, name: open.name, rings: [ring] });
    pushBox(ring);
    if (open.kind === "garden") {
      // Plant orchard/vineyard trees inside open market gardens.
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let gx = x0 + 3; gx < x1 - 2; gx += 6.5) {
        for (let gz = z0 + 3; gz < z1 - 2; gz += 6.5) {
          if (insideRing([gx, gz], ring)) trees.push([gx, gz]);
        }
      }
    }
    continue;
  }
  // Skip pure market-garden plots > 1,000 m2 as buildings; represent as gardens with trees.
  if (/^market garden/i.test(p.desc) && p.areaSqm > 600) {
    covers.push({ kind: "garden", rings: [ring] });
    pushBox(ring);
    continue;
  }
  const lm = PBMP_LANDMARKS[p.id];
  if (!lm && overlapsOsmMonument(ring)) continue;
  const spec = lm ?? pbmpUseAndHeight(p);
  const name = p.id === "r7-i7-p30" ? "VII.7.30" : lm?.name ?? (p.title.length > 3 && p.areaSqm > 260 ? p.title : undefined);
  buildings.push({ rings: [ring], use: spec.use, roof: spec.roof, heightDm: spec.heightDm, baseDm: 0, year: 79, ...(name && { name }) });
  if (lm) recordLandmark(lm.name, ring);
  pushBox(ring);
}

// 4. Add Palaestra Grande & Stabian Baths swimming pools (Natatio) as water + Palaestra plane trees.
for (const el of osm.elements) {
  if (el.type === "way" && /^Natatio$/i.test(el.tags?.["name"] ?? "")) {
    const ring = osmRing(el);
    if (ring.length >= 3) {
      waters.push([ring]);
      const [nx, nz] = centroid(ring);
      // Jashemski's excavated double row of shade plane trees around the Palaestra Grande yard.
      for (let k = -4; k <= 4; k++) {
        for (const side of [-1, 1]) {
          trees.push([nx + k * 4.2 + side * 0.4, nz + side * 12.5]);
        }
      }
    }
  }
}
// Stabian Baths open-air natatio basin (attested west side of Stabian Baths palaestra).
{
  const [sx, sz] = proj.point([40.74986, 14.48752]);
  waters.push([ensureCCW([[sx - 2.6, sz - 1.2], [sx + 2.6, sz - 1.2], [sx + 2.6, sz + 1.2], [sx - 2.6, sz + 1.2]])]);
}
// Open piazzale around the Amphitheatre.
{
  const [ax, az] = proj.point([40.7512, 14.4950]);
  covers.push({ kind: "square", name: "Piazzale dell'Anfiteatro", rings: [ensureCCW([[ax - 16, az - 18], [ax + 12, az - 18], [ax + 12, az + 18], [ax - 16, az + 18]])] });
}

// 5. Add the 12 fortification towers (Torre I-XII) and 7 arched city gates + wall circuit.
const gatePoints: P[] = [];
for (const g of POMPEII_GATE_SPECS) {
  const [gx, gz] = proj.point([g.lat, g.lon]);
  gatePoints.push([gx, gz]);
  const a = g.angleDeg * (Math.PI / 180), ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  // Via Marina runs uphill through the gate. The OSM node is near the outer portal.
  const marina = g.id === "porta-marina";
  const hw = marina ? marinaDepth / (2 * CITY_UNIT) : 2.6, hd = marina ? marinaWidth / (2 * CITY_UNIT) : 1.9;
  const advance = marina ? 9 / CITY_UNIT : 0;
  const cx = gx + ux * advance, cz = gz + uz * advance;
  const ring = ensureCCW([
    [cx - ux * hw - vx * hd, cz - uz * hw - vz * hd],
    [cx + ux * hw - vx * hd, cz + uz * hw - vz * hd],
    [cx + ux * hw + vx * hd, cz + uz * hw + vz * hd],
    [cx - ux * hw + vx * hd, cz - uz * hw + vz * hd],
  ]);
  buildings.push({ rings: [ring], use: "civic", roof: "flat", heightDm: 102, baseDm: 0, year: 79, name: g.name });
  recordLandmark(g.name, ring);
  pushBox(ring);
}

const towerCentres: P[] = [];
for (const el of osm.elements) {
  if (el.type === "way" && /^Torre /i.test(el.tags?.["name"] ?? "")) {
    const ring = osmRing(el);
    if (ring.length < 3 || !insideRing(centroid(ring), outline)) continue;
    towerCentres.push(centroid(ring));
    buildings.push({ rings: [ring], use: "ruin", roof: "flat", heightDm: 124, baseDm: 0, year: 79, name: el.tags!["name"]! });
    pushBox(ring);
  }
}

// Fortification wall segments connecting the circuit around Pompeii.
const wallSegments = buildFortificationWalls(wallRing, gatePoints, towerCentres);
for (const w of wallSegments) {
  buildings.push(w);
  pushBox(w.rings[0]!);
}

// 6. Unexcavated insula infill in Regiones III, IV, V and northern IX.
const unexcavatedRings = regions
  .filter((r) => ["r3", "r4", "r5", "r9"].includes(r.id))
  .map((r) => simplifyRing(projectLonLatRing(r.ring, proj), 0.3));
const infill = buildUnexcavatedInfill(wallRing, occupiedBoxes, unexcavatedRings);
for (const b of infill.buildings) buildings.push(b);
for (const g of infill.gardens) {
  covers.push({ kind: "garden", rings: [g] });
  const c = centroid(g);
  trees.push(c, [c[0] + 1.8, c[1] - 1.4]);
}

// 7. Ancient street network from OSM + projected unexcavated grid ways.
const EXCLUDE_STREET = /Autostrada|Plinio|Minutella|Ravallese|Pironti|Segni|D'Acquisto|Mazzini|Roma|Giuliana|Curato|Ginestre|Misteri|Bartolomeo|Esedra|Nolana II|fuori le mura|picnic/i;
for (const el of osm.elements) {
  if (el.type !== "way" || !el.tags?.["highway"] || !el.nodes || el.nodes.length < 2) continue;
  const hw = el.tags["highway"];
  const name = el.tags["name"];
  if (name && EXCLUDE_STREET.test(name)) continue;
  if (["motorway", "motorway_link", "primary", "secondary", "tertiary", "residential", "unclassified", "cycleway"].includes(hw)) continue;
  const pts = el.nodes
    .map((id) => osm.nodes.get(id))
    .filter((p): p is [number, number] => !!p)
    .map(([lon, lat]) => proj.point([lat, lon]));
  // Keep segments inside the city outline.
  const kept: P[] = [];
  const flush = (): void => {
    if (kept.length >= 2) {
      let kind: WayKind = "footway";
      let widthDm = 28;
      let flags = 0;
      if (name && PEDESTRIAN_STREETS.has(name)) {
        kind = "pedestrian";
        widthDm = 42;
      } else if (name && MAIN_ARTERIES.has(name)) {
        // Via dell'Abbondanza west approaching the Forum is pedestrianized (Poehler 2017).
        const mid = kept[Math.floor(kept.length / 2)]!;
        const forumApproach = name === "Via dell'Abbondanza" && mid[0] < -118;
        kind = forumApproach ? "pedestrian" : "main";
        widthDm = forumApproach ? 48 : 54;
        flags = forumApproach ? 0 : WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT;
      } else if (name && (/^(Via|Vicolo)\b/i.test(name))) {
        kind = "street";
        widthDm = 36;
        flags = WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT | (ONEWAY_STREETS.has(name) ? WAY_ONEWAY : 0);
      } else if (hw === "steps") {
        kind = "steps";
        widthDm = 24;
      } else if (hw === "pedestrian") {
        kind = "pedestrian";
        widthDm = 32;
      } else {
        kind = "footway";
        widthDm = 22;
      }
      if (el.tags?.["covered"] === "yes" || el.tags?.["tunnel"] === "building_passage") flags |= WAY_PASSAGE;
      ways.push({ kind, flags, layer: 0, ...(name && { name }), widthDm, lanes: kind === "main" ? 2 : 1, points: [...kept] });
    }
    kept.length = 0;
  };
  for (const pt of pts) {
    if (insideRing(pt, outline)) kept.push(pt);
    else flush();
  }
  flush();
}
for (const w of infill.ways) ways.push(w);

// Add pedestrian crossings across the Forum plaza so every Forum landmark connects directly.
const fS = proj.point([40.74892, 14.48495]), fM = proj.point([40.74942, 14.48476]), fN = proj.point([40.74985, 14.48458]);
const fW = proj.point([40.74938, 14.48445]), fE = proj.point([40.74946, 14.48512]);
ways.push(
  { kind: "pedestrian", flags: 0, layer: 0, name: "Forum of Pompeii", widthDm: 46, lanes: 1, points: [fS, fM, fN] },
  { kind: "pedestrian", flags: 0, layer: 0, name: "Forum of Pompeii", widthDm: 40, lanes: 1, points: [fW, fM, fE] },
);

// 8. Trees, stepping-stone crossings and oil-lamp / brazier street lights.
for (const el of osm.elements) {
  if (el.type !== "node" || el.lon === undefined || el.lat === undefined) continue;
  const pt = proj.point([el.lat, el.lon]);
  if (!insideRing(pt, outline)) continue;
  if (el.tags?.["natural"] === "tree") trees.push(pt);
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

// 9. Encode CityMapFile (version 2).
const names: string[] = [];
const nameIndex = new Map<string, number>();
const nameOf = (s?: string): number => {
  if (!s) return -1;
  let id = nameIndex.get(s);
  if (id === undefined) { id = names.length; names.push(s); nameIndex.set(s, id); }
  return id;
};

let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (const [x, z] of outline) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }

const bounds: readonly [number, number, number, number] = [Math.floor(minX), Math.ceil(maxX), Math.floor(minZ), Math.ceil(maxZ)];
appendSuburbanGateWays(proj, bounds, (p) => insideRing(p, outline), ways, buildings, trees);
const { terrain, horizon } = await bakePompeiiTerrainAndHorizon(demDir, proj, bounds, outline);
const file: CityMapFile = {
  version: CITY_MAP_VERSION,
  attribution: "Map data © OpenStreetMap contributors (ODbL); Pompeii GIS: PBMP / P-LOD (CC BY); Gazetteer: Pleiades (CC-BY 3.0); Elevation: TINITALY 1.1 (Tarquini et al. 2023, CC BY 4.0), AWS Terrain Tiles (EU-DEM / SRTM)",
  unit: CITY_UNIT,
  origin: POMPEII_ORIGIN,
  outline: [],
  bounds: [...bounds],
  names,
  buildings: { rings: [], use: [], roof: [], height: [], base: [], year: [], named: [], outline: [], partOf: [] },
  water: { rings: [] },
  cover: { kind: [], name: [], rings: [] },
  canals: { name: [], points: [] },
  ways: { kind: [], flags: [], layer: [], name: [], width: [], lanes: [], points: [] },
  rails: { kind: [], flags: [], points: [] },
  trees: [],
  stops: { kind: [], name: [], points: [] },
  furniture: { kind: [], points: [] },
  barriers: { kind: [], points: [] },
  terrain,
  horizon,
};
encodeRun(outline, file.outline);
buildings.forEach((b, idx) => {
  file.buildings.rings.push(b.rings.length);
  for (const r of b.rings) encodeRun(r, file.buildings.rings);
  file.buildings.use.push(BUILDING_USES.indexOf(b.use));
  file.buildings.roof.push(ROOF_SHAPES.indexOf(b.roof));
  file.buildings.height.push(b.heightDm);
  file.buildings.base.push(b.baseDm);
  file.buildings.year.push(b.year);
  if (b.name) file.buildings.named.push(idx, nameOf(b.name));
});
for (const w of waters) { file.water.rings.push(w.length); for (const r of w) encodeRun(r, file.water.rings); }
for (const c of covers) {
  file.cover.kind.push(COVER_KINDS.indexOf(c.kind));
  file.cover.name.push(nameOf(c.name));
  file.cover.rings.push(c.rings.length);
  for (const r of c.rings) encodeRun(r, file.cover.rings);
}
for (const w of ways) {
  file.ways.kind.push(WAY_KINDS.indexOf(w.kind));
  file.ways.flags.push(w.flags);
  file.ways.layer.push(w.layer);
  file.ways.name.push(nameOf(w.name));
  file.ways.width.push(w.widthDm);
  file.ways.lanes.push(w.lanes);
  encodeRun(w.points, file.ways.points);
}
encodeRun(trees, file.trees);
for (const f of furniture) file.furniture.kind.push(FURNITURE_KINDS.indexOf(f.kind));
encodeRun(furniture.map((f) => f.at), file.furniture.points);

// 10. Write areas.geo.json and map.json (city.json is hand-maintained beside them).
const areasGeoJson = buildPompeiiAreasGeoJson(extentLonLat, regions, landmarkCenters);
await mkdir(outDir, { recursive: true });
await writeFile(new URL("areas.geo.json", outDir), JSON.stringify(areasGeoJson, null, 2) + "\n");
await writeFile(new URL("map.json", outDir), JSON.stringify(file) + "\n");
console.log(`Pompeii map baked: ${buildings.length} buildings, ${ways.length} ways, ${covers.length} covers, ${waters.length} water, ${trees.length} trees, ${furniture.length} furniture, ${landmarkCenters.size} landmarks`);
await settle("pompeii");
