// Static metadata, landmark definitions and city.json / areas.geo.json builders for the Pompeii AD 79 map bake.
import { readFile } from "node:fs/promises";
import { forumPoint, marinaDepth, marinaWidth } from "../src/worlds/engines/street/layout/pompeii-forum-frame.ts";
import { CITY_UNIT } from "@noopolis/model";
import type { MapBuilding } from "../src/worlds/engines/street/layout/city-map-buildings.ts";
import {
  BUILDING_USES, CITY_MAP_VERSION, COVER_KINDS, FURNITURE_KINDS, ROOF_SHAPES, WAY_KINDS, encodeRun,
  type BuildingUse, type CityHorizonFile, type CityMapFile, type CoverKind, type FurnitureKind, type RoofShape,
} from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pompeiiHouse } from "../src/worlds/engines/street/layout/pompeii-house-plan.ts";
import { orientedBox, pointInRing, ringArea } from "../src/worlds/shared/layout/footprint-geometry.ts";
import { footprintOverlap } from "../src/worlds/shared/layout/footprint-overlap.ts";
import { orientRing, subtractPolygon } from "../src/worlds/engines/street/layout/city-map-clip.ts";
import {
  POMPEII_ORIGIN, REGIO_NAMES, centroid, ensureCCW, simplifyRing,
  type BakedBuilding, type BakedWay, type P, type PbmpEntity,
} from "./city-map-bake-pompeii-data.ts";
import { boxesMeet, makeRingEntry, ringBox, type RingEntry } from "./city-map-bake-pompeii-geo.ts";

export interface GateSpec {
  id: string;
  name: string;
  lat: number;
  lon: number;
  angleDeg: number;
}

export interface OsmMonumentSpec {
  match: RegExp;
  name: string;
  use: BuildingUse;
  heightDm: number;
  roof: RoofShape;
}

export const OPEN_COVERS: Readonly<Record<string, { kind: CoverKind; name: string }>> = {
  "r7-i8-p1": { kind: "square", name: "Forum of Pompeii" },
  "r8-i7-p30": { kind: "square", name: "Triangular Forum" },
  "r2-i5-p2": { kind: "garden", name: "Foro Boario Vineyard" },
  "r1-i22-p2": { kind: "garden", name: "Orto dei Fuggiaschi" },
  "r2-i8-p6": { kind: "garden", name: "Garden of Hercules" },
};

// P-LOD properties whose first alphabetical plod-english-title is a historic misattribution or source typo.
// VII.7.30 lists "Aedes of Apollo" first (a misidentification of VII.7.32); I.6.15 lists `Casa dei ""Vei""`.
export const PBMP_LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  "r1-i6-p15": "Casa dei Ceii",
  "r7-i7-p30": "VII.7.30",
};

export const OSM_MONUMENT_SPECS: readonly OsmMonumentSpec[] = [
  { match: /^Tempio di Giove/i, name: "Temple of Jupiter", use: "church", heightDm: 155, roof: "gabled" },
  { match: /^Teatro Grande/i, name: "Large Theatre", use: "civic", heightDm: 135, roof: "flat" },
  { match: /^Teatro Piccolo/i, name: "Odeon", use: "civic", heightDm: 118, roof: "hipped" },
  { match: /^Castellum Aquae$/i, name: "Castellum Aquae", use: "works", heightDm: 95, roof: "flat" },
];

export const POMPEII_GATE_SPECS: readonly GateSpec[] = [
  { id: "porta-marina", name: "Porta Marina", lat: 40.74851, lon: 14.48308, angleDeg: -16.5 },
  { id: "porta-ercolano", name: "Porta di Ercolano", lat: 40.75183, lon: 14.48111, angleDeg: -38 },
  { id: "porta-vesuvio", name: "Porta Vesuvio", lat: 40.75338, lon: 14.48410, angleDeg: 16 },
  { id: "porta-nola", name: "Porta Nola", lat: 40.75372, lon: 14.49080, angleDeg: -10 },
  { id: "porta-sarno", name: "Porta Sarno", lat: 40.75281, lon: 14.49442, angleDeg: -50 },
  { id: "porta-nocera", name: "Porta Nocera", lat: 40.74951, lon: 14.49344, angleDeg: 32 },
  { id: "porta-stabia", name: "Porta di Stabia", lat: 40.74833, lon: 14.48996, angleDeg: 22 },
];

export const POMPEII_LANDMARK_IDS: readonly { id: string; name: string; builder: string }[] = [
  { id: "temple-of-jupiter", name: "Temple of Jupiter", builder: "pompeii/temple-of-jupiter" },
  { id: "basilica", name: "Basilica of Pompeii", builder: "pompeii/basilica" },
  { id: "temple-of-apollo", name: "Temple of Apollo", builder: "pompeii/temple-of-apollo" },
  { id: "eumachia", name: "Building of Eumachia", builder: "pompeii/eumachia" },
  { id: "macellum", name: "Macellum", builder: "pompeii/macellum" },
  { id: "curia", name: "Curia of Pompeii", builder: "pompeii/curia" },
  { id: "west-office", name: "Western Municipal Hall", builder: "pompeii/curia" },
  { id: "east-office", name: "Eastern Municipal Hall", builder: "pompeii/curia" },
  { id: "holitorium", name: "Forum Holitorium", builder: "pompeii/holitorium" },
  { id: "genius-augusti", name: "Temple of the Genius Augusti", builder: "pompeii/genius-augusti" },
  { id: "lares", name: "Sanctuary of the Public Lares", builder: "pompeii/lares" },
  { id: "comitium", name: "Comitium", builder: "pompeii/comitium" },
  { id: "fortuna", name: "Temple of Fortuna Augusta", builder: "pompeii/fortuna" },
  { id: "stabian-baths", name: "Stabian Baths", builder: "pompeii/stabian-baths" },
  { id: "forum-baths", name: "Forum Baths", builder: "pompeii/forum-baths" },
  { id: "amphitheatre", name: "Amphitheatre of Pompeii", builder: "pompeii/amphitheatre" },
  { id: "palaestra-grande", name: "Palaestra Grande", builder: "pompeii/palaestra-grande" },
  { id: "large-theatre", name: "Large Theatre", builder: "pompeii/large-theatre" },
  { id: "odeon", name: "Odeon", builder: "pompeii/odeon" },
  { id: "quadriporticus", name: "Quadriporticus of the Theatres", builder: "pompeii/quadriporticus" },
  { id: "temple-of-isis", name: "Temple of Isis", builder: "pompeii/temple-of-isis" },
  { id: "house-of-the-faun", name: "House of the Faun", builder: "pompeii/house-of-the-faun" },
  { id: "castellum-aquae", name: "Castellum Aquae", builder: "pompeii/castellum-aquae" },
  { id: "bakery-modestus", name: "Bakery of Modestus", builder: "pompeii/bakery-modestus" },
  { id: "fullonica-stephanus", name: "Fullonica of Stephanus", builder: "pompeii/fullonica-stephanus" },
  { id: "thermopolium-placidus", name: "Thermopolium of Vetutius Placidus", builder: "pompeii/thermopolium-placidus" },
  { id: "temple-of-venus", name: "Temple of Venus", builder: "pompeii/temple-of-venus" },
  { id: "central-baths", name: "Central Baths", builder: "pompeii/central-baths" },
  { id: "palaestra-baths", name: "Balneae et palaestra", builder: "pompeii/palaestra-baths" },
  { id: "samnite-palaestra", name: "Area et porticus of Vibius Vinicus", builder: "pompeii/samnite-palaestra" },
  { id: "triangular-forum", name: "Triangular Forum", builder: "pompeii/triangular-forum" },
  ...POMPEII_GATE_SPECS.map((g) => ({ id: g.id, name: g.name, builder: "pompeii/city-gate" })),
];

export function buildPompeiiAreasGeoJson(
  extentLonLat: [number, number][],
  regions: readonly PbmpEntity[],
  landmarkCenters: ReadonlyMap<string, [number, number]>,
): { type: "FeatureCollection"; features: unknown[] } {
  const features: unknown[] = [
    { type: "Feature", id: "extent", properties: { role: "extent", name: "Pompeii (AD 79)" }, geometry: { type: "Polygon", coordinates: [extentLonLat] } },
  ];
  const districtRegions = new Set(["r1", "r2", "r6", "r7", "r8", "r9"]);
  for (const r of regions) {
    const meta = REGIO_NAMES[r.id];
    if (!meta) continue;
    const ring = [...r.ring, r.ring[0]!].map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
    const isDistrict = districtRegions.has(r.id);
    features.push({
      type: "Feature",
      id: meta.slug,
      properties: isDistrict ? { role: "district", name: meta.name } : { role: "neighbourhood", name: meta.name, district: meta.district },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  }
  for (const lm of POMPEII_LANDMARK_IDS) {
    const pt = landmarkCenters.get(lm.name);
    if (!pt) continue;
    features.push({
      type: "Feature",
      id: lm.id,
      properties: { role: "landmark", name: lm.name },
      geometry: { type: "Point", coordinates: pt },
    });
  }
  return { type: "FeatureCollection", features };
}

/** Restores full published Temple of Jupiter podium (37 m x 17 m, Mau 1899) over OSM's standing cella core. */
export function normalizeOsmMonumentRing(name: string, ring: P[]): P[] {
  if (name !== "Temple of Jupiter") return ring;
  const ob = orientedBox(ring);
  const [ux, uz] = ob.u[1] > 0 ? ob.u : [-ob.u[0], -ob.u[1]];
  const vx = -uz, vz = ux;
  // P-LOD VII.8.1 spaces A/B locate the cella axis and the north edge of the podium.
  const [cx, cz] = forumPoint(-4.65, -61.9);
  const halfL = 37 / (2 * CITY_UNIT), halfW = 17 / (2 * CITY_UNIT);
  const shiftS = (37 - (ob.hi[0] - ob.lo[0]) * CITY_UNIT) / (2 * CITY_UNIT);
  const mx = cx + ux * shiftS, mz = cz + uz * shiftS;
  return ensureCCW([
    [mx - ux * halfL - vx * halfW, mz - uz * halfL - vz * halfW],
    [mx + ux * halfL - vx * halfW, mz + uz * halfL - vz * halfW],
    [mx + ux * halfL + vx * halfW, mz + uz * halfL + vz * halfW],
    [mx - ux * halfL + vx * halfW, mz - uz * halfL + vz * halfW],
  ]);
}

/** Trims fallback OSM monument footprints clear of overlapping surveyed P-LOD parcels so P-LOD wins over OSM. */
export function clipOsmMonumentsToParcels(
  buildings: BakedBuilding[],
  monumentCount: number,
  parcels: readonly RingEntry[],
  monumentRings: RingEntry[],
  protectedRings: RingEntry[],
  onClipped?: (name: string, ring: readonly P[]) => void,
): number {
  let clipped = 0;
  for (let i = 0; i < monumentCount; i++) {
    const b = buildings[i]!;
    let ring = orientRing(b.rings[0]!, true);
    let entry = makeRingEntry(ring);
    const origArea = entry.area;
    let changed = false;
    for (const p of parcels) {
      if (!boxesMeet(entry.box, p.box) || footprintOverlap([ring], [p.ring]) <= 0.05) continue;
      const { pieces } = subtractPolygon(ring, orientRing(p.ring, true));
      const best = pieces.sort((a, c) => ringArea(c) - ringArea(a))[0];
      if (!best || ringArea(best) < origArea * 0.5) continue;
      ring = best;
      entry = makeRingEntry(ring);
      changed = true;
    }
    if (!changed) continue;
    const next = simplifyRing(ring, 0.04);
    b.rings = [next];
    const nextEntry = makeRingEntry(next);
    monumentRings[i] = nextEntry;
    protectedRings[i] = nextEntry;
    if (b.name) onClipped?.(b.name, next);
    clipped++;
  }
  return clipped;
}

interface HousePlotRow {
  id: string;
  cx: number;
  cz: number;
  degrees: number;
  spaces: Record<string, number[]>;
}

/** Loads world-space open garden rings from `house-plots.json` so OSM trees stay in open gardens and clear of roofed rooms. */
export async function loadOpenHouseGardens(
  buildings: readonly BakedBuilding[],
  propIdsByIndex: ReadonlyMap<number, string>,
  housePlotsPath: URL | string,
): Promise<RingEntry[]> {
  let raw: Record<string, HousePlotRow>;
  try {
    raw = JSON.parse(await readFile(housePlotsPath, "utf8")) as Record<string, HousePlotRow>;
  } catch {
    return [];
  }
  const byPropId = new Map<string, { b: BakedBuilding; index: number }>();
  for (const [idx, pid] of propIdsByIndex) {
    const b = buildings[idx];
    if (b) byPropId.set(pid, { b, index: idx });
  }
  const gardens: RingEntry[] = [];
  for (const [boxKey, plot] of Object.entries(raw)) {
    const match = byPropId.get(plot.id);
    if (!match) continue;
    const rad = (plot.degrees * Math.PI) / 180;
    const u = Math.cos(rad), v = Math.sin(rad);
    const toWorld = ([x, z]: P): P => [plot.cx + (x * u + z * v) / CITY_UNIT, plot.cz + (x * v - z * u) / CITY_UNIT];
    const parts = boxKey.split(",").map(Number);
    const box: [number, number, number, number] = parts.length === 4 && parts.every(Number.isFinite)
      ? [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
      : [...ringBox(match.b.rings[0]!)];
    const proxy: MapBuilding = {
      index: match.index,
      rings: match.b.rings,
      use: match.b.use,
      roof: match.b.roof,
      top: match.b.heightDm / 10 / CITY_UNIT,
      base: match.b.baseDm / 10 / CITY_UNIT,
      year: match.b.year,
      ...(match.b.name && { name: match.b.name }),
      centre: centroid(match.b.rings[0]!),
      box,
    };
    const house = pompeiiHouse(proxy);
    const hasRoleData = Boolean(house && "planKind" in house);
    if (house) {
      for (const r of house.rooms) {
        const isGarden = (r.use as string) === "garden" || Boolean((r as { unroofed?: boolean }).unroofed);
        if (!isGarden || r.ring.length < 3) continue;
        gardens.push(makeRingEntry(r.ring.map((pt) => house.world(pt[0], pt[1]))));
      }
    }
    if (!hasRoleData) {
      const rings = Object.values(plot.spaces).map((xy): P[] => {
        const ring: P[] = [];
        for (let i = 0; i < xy.length; i += 2) ring.push([xy[i]! / 100, xy[i + 1]! / 100]);
        return ring;
      }).filter((r) => r.length >= 3);
      for (let i = 0; i < rings.length; i++) {
        const a = rings[i]!, areaA = Math.abs(ringArea(a));
        if (areaA < 30) continue;
        const nested = rings.some((b, j) => j !== i && Math.abs(ringArea(b)) > areaA && a.every((pt) => pointInRing(pt, b)));
        if (nested) gardens.push(makeRingEntry(a.map(toWorld)));
      }
    }
  }
  return gardens;
}

/** Builds a city gate footprint ring (open-ended C-shaped vault for Porta Marina so Via Marina stays unobstructed). */
export function buildGateRing(spec: GateSpec, [gx, gz]: P): P[] {
  const a = spec.angleDeg * (Math.PI / 180), ux = Math.cos(a), uz = Math.sin(a), vx = -uz, vz = ux;
  const marina = spec.id === "porta-marina";
  const hw = marina ? marinaDepth / (2 * CITY_UNIT) : 2.6, hd = marina ? marinaWidth / (2 * CITY_UNIT) : 1.9;
  const advance = marina ? 9 / CITY_UNIT : 0;
  const cx = gx + ux * advance, cz = gz + uz * advance;
  if (!marina) {
    return ensureCCW([
      [cx - ux * hw - vx * hd, cz - uz * hw - vz * hd],
      [cx + ux * hw - vx * hd, cz + uz * hw - vz * hd],
      [cx + ux * hw + vx * hd, cz + uz * hw + vz * hd],
      [cx - ux * hw + vx * hd, cz - uz * hw + vz * hd],
    ]);
  }
  const wallT = 1.2 / CITY_UNIT, endT = 0.6 / CITY_UNIT;
  return ensureCCW([
    [cx - ux * hw - vx * hd, cz - uz * hw - vz * hd],
    [cx + ux * hw - vx * hd, cz + uz * hw - vz * hd],
    [cx + ux * hw - vx * (hd - wallT), cz + uz * hw - vz * (hd - wallT)],
    [cx - ux * (hw - endT) - vx * (hd - wallT), cz - uz * (hw - endT) - vz * (hd - wallT)],
    [cx - ux * (hw - endT) + vx * (hd - wallT), cz - uz * (hw - endT) + vz * (hd - wallT)],
    [cx + ux * hw + vx * (hd - wallT), cz + uz * hw + vz * (hd - wallT)],
    [cx + ux * hw + vx * hd, cz + uz * hw + vz * hd],
    [cx - ux * hw + vx * hd, cz - uz * hw + vz * hd],
  ]);
}

/** Keeps an OSM tree when it stands outside solid buildings or inside an open unroofed house garden. */
export function keepOsmTree(pt: P, solidBuildings: readonly RingEntry[], openGardens: readonly RingEntry[]): boolean {
  for (const g of openGardens) {
    if (pt[0] >= g.box[0] && pt[0] <= g.box[1] && pt[1] >= g.box[2] && pt[1] <= g.box[3] && pointInRing(pt, g.ring)) {
      return true;
    }
  }
  for (const b of solidBuildings) {
    if (pt[0] >= b.box[0] && pt[0] <= b.box[1] && pt[1] >= b.box[2] && pt[1] <= b.box[3] && pointInRing(pt, b.ring)) {
      return false;
    }
  }
  return true;
}

export interface PompeiiMapPayload {
  attribution: string;
  outline: readonly P[];
  bounds: readonly [number, number, number, number];
  buildings: readonly BakedBuilding[];
  waters: readonly P[][][];
  covers: readonly { kind: CoverKind; name?: string; rings: P[][] }[];
  ways: readonly BakedWay[];
  trees: readonly P[];
  furniture: readonly { kind: FurnitureKind; at: P }[];
  terrain: { cols: number; rows: number; heights: number[] };
  horizon: CityHorizonFile;
}

/** Encodes the baked Pompeii geometry, terrain and horizon into a version-2 CityMapFile. */
export function encodePompeiiMapFile(data: PompeiiMapPayload): CityMapFile {
  const names: string[] = [];
  const nameIndex = new Map<string, number>();
  const nameOf = (s?: string): number => {
    if (!s) return -1;
    let id = nameIndex.get(s);
    if (id === undefined) { id = names.length; names.push(s); nameIndex.set(s, id); }
    return id;
  };
  const file: CityMapFile = {
    version: CITY_MAP_VERSION,
    attribution: data.attribution,
    unit: CITY_UNIT,
    origin: POMPEII_ORIGIN,
    outline: [],
    bounds: [...data.bounds],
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
    terrain: data.terrain,
    horizon: data.horizon,
  };
  encodeRun(data.outline, file.outline);
  data.buildings.forEach((b, idx) => {
    file.buildings.rings.push(b.rings.length);
    for (const r of b.rings) encodeRun(r, file.buildings.rings);
    file.buildings.use.push(BUILDING_USES.indexOf(b.use));
    file.buildings.roof.push(ROOF_SHAPES.indexOf(b.roof));
    file.buildings.height.push(b.heightDm);
    file.buildings.base.push(b.baseDm);
    file.buildings.year.push(b.year);
    if (b.name) file.buildings.named.push(idx, nameOf(b.name));
  });
  for (const w of data.waters) { file.water.rings.push(w.length); for (const r of w) encodeRun(r, file.water.rings); }
  for (const c of data.covers) {
    file.cover.kind.push(COVER_KINDS.indexOf(c.kind));
    file.cover.name.push(nameOf(c.name));
    file.cover.rings.push(c.rings.length);
    for (const r of c.rings) encodeRun(r, file.cover.rings);
  }
  for (const w of data.ways) {
    file.ways.kind.push(WAY_KINDS.indexOf(w.kind));
    file.ways.flags.push(w.flags);
    file.ways.layer.push(w.layer);
    file.ways.name.push(nameOf(w.name));
    file.ways.width.push(w.widthDm);
    file.ways.lanes.push(w.lanes);
    encodeRun(w.points, file.ways.points);
  }
  encodeRun(data.trees, file.trees);
  for (const f of data.furniture) file.furniture.kind.push(FURNITURE_KINDS.indexOf(f.kind));
  encodeRun(data.furniture.map((f) => f.at), file.furniture.points);
  return file;
}
