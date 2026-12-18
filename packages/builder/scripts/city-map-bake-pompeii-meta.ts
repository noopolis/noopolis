// Static metadata, landmark definitions and city.json / areas.geo.json builders for the Pompeii AD 79 map bake.
import { forumPoint } from "../src/worlds/engines/street/layout/pompeii-forum-frame.ts";
import { CITY_UNIT } from "@noopolis/model";
import type { BuildingUse, CoverKind, RoofShape } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { orientedBox } from "../src/worlds/shared/layout/footprint-geometry.ts";
import { REGIO_NAMES, ensureCCW, type P, type PbmpEntity } from "./city-map-bake-pompeii-data.ts";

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

export const OSM_MONUMENT_SPECS: readonly OsmMonumentSpec[] = [
  { match: /^Tempio di Giove/i, name: "Temple of Jupiter", use: "church", heightDm: 155, roof: "gabled" },
  { match: /^Teatro Grande/i, name: "Large Theatre", use: "civic", heightDm: 135, roof: "flat" },
  { match: /^Teatro Piccolo/i, name: "Odeon", use: "civic", heightDm: 118, roof: "hipped" },
  { match: /^Castellum Aquae$/i, name: "Castellum Aquae", use: "works", heightDm: 95, roof: "flat" },
  { match: /^Panificio di Popidius Priscus/i, name: "Bakery of Popidius Priscus", use: "works", heightDm: 62, roof: "gabled" },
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
