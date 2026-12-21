// Domestic, hydraulic, commercial and fortification landmarks of Pompeii AD 79, built on the shared ancient
// orders & landmark kits and seated on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { centreOf, edgesOf, landmarkBaseY, landmarkFrame, onEdge, prism, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

export const FAUN_TOP = 3.6;
export const CASTELLUM_TOP = 4.2;
export const WORKSHOP_TOP = 3.2;

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

/** House of the Faun (VI.12.2): 2,930 m2 double-atrium, double-peristyle domus built from its measured P-LOD plan. */
export function drawHouseOfTheFaun(m: CitySolids, map: CityMap, b: MapBuilding, home?: string): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const plan = pompeiiHouse(b);
  if (plan) {
    const ownerId = m.faces.at(-1)?.owner ?? home ?? null;
    for (const face of pompeiiHouseMesh(plan, false).faces) {
      m.surface(face.points.map((p) => housePoint(plan, b.base, p)), face.paint, ownerId, face.figure, face.shade);
    }
    return GROUND_Y + b.base + (plan.height + 1.45) / CITY_UNIT;
  }
  const f = landmarkFrame(outer);
  boxAt(m, f, 0, base, 0, f.halfU * 1.94, 2.45, f.halfV * 1.94, C.plaster);
  return base + 3.2;
}

/** Castellum Aquae (VI.16): Aqua Augusta terminus water distributor at Porta Vesuvio with triple blind arches. */
export function drawCastellumAquae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b), h = 3.15;
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.24, C.tuff);
  prism(m, outer, base + 0.24, base + 0.24 + h, C.brick, C.travertine);
  const edges = edgesOf(outer);
  const south = edges.reduce((best, e) => (e.n[1] > best.n[1] ? e : best), edges[0]!);
  const yaw = Math.atan2(south.u[1], south.u[0]);
  for (const frac of [0.22, 0.5, 0.78]) {
    const [ax, az] = onEdge(south, south.length * frac, 0.01);
    m.box(ax, base + 0.55, az, south.length * 0.18, h * 0.62, 0.06, C.shade, yaw);
    m.box(ax, base + 0.55 + h * 0.62, az, south.length * 0.22, 0.16, 0.08, C.travertine, yaw);
  }
  const [cx, cz] = centreOf(outer);
  const minD = Math.min(...edges.map((e) => Math.abs((cx - e.a[0]) * e.n[0] + (cz - e.a[1]) * e.n[1])));
  m.crown(cx, base + 0.24 + h, cz, Math.max(0.4, minD * 0.85), 0.72, C.terracotta);
  return base + h + 1.05;
}

/** Bakery of Modestus (VII.1.36): pistrinum built from its measured 11-room P-LOD plan with mill court and oven. */
export function drawBakery(m: CitySolids, map: CityMap, b: MapBuilding, home?: string): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const plan = pompeiiHouse(b);
  if (plan) {
    const ownerId = m.faces.at(-1)?.owner ?? home ?? null;
    for (const face of pompeiiHouseMesh(plan, false).faces) {
      m.surface(face.points.map((p) => housePoint(plan, b.base, p)), face.paint, ownerId, face.figure, face.shade);
    }
    return GROUND_Y + b.base + (plan.height + 1.2) / CITY_UNIT;
  }
  const f = landmarkFrame(outer), h = 2.35;
  prism(m, outer, base, base + 0.12, C.tuff);
  prism(m, outer, base + 0.12, base + 0.12 + h, C.ochre, C.plaster);
  ridgeRoof(m, outer, base + 0.12 + h, 0.65, C.terracotta, C.plaster, C.terracottaDark);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const [ox, oz] = f.at(cu, cv);
  m.crown(ox, base + 0.12 + h + 0.45, oz, Math.min(0.85, Math.min(len, wid) * 0.25), 0.75, C.brickDark);
  return base + h + 1.3;
}

/** Fullonica of Stephanus (I.6.7): measured P-LOD cloth laundry with open Via dell'Abbondanza entrance. */
export function drawFullonica(m: CitySolids, map: CityMap, b: MapBuilding, home?: string): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const plan = pompeiiHouse(b);
  if (plan) {
    const ownerId = m.faces.at(-1)?.owner ?? home ?? null;
    for (const face of pompeiiHouseMesh(plan, false).faces) {
      m.surface(face.points.map((p) => housePoint(plan, b.base, p)), face.paint, ownerId, face.figure, face.shade);
    }
    return GROUND_Y + b.base + (plan.height + 1.45) / CITY_UNIT;
  }
  const h = 2.55;
  prism(m, outer, base, base + 0.12, C.travertine);
  prism(m, outer, base + 0.12, base + 0.97, C.pompeianRed);
  prism(m, outer, base + 0.97, base + 0.12 + h, C.plaster);
  ridgeRoof(m, outer, base + 0.12 + h, 0.68, C.terracotta, C.plaster, C.terracottaDark);
  return base + 0.12 + h + 0.68;
}

/** Thermopolium of Vetutius Placidus (I.8.8-9): built from its measured 10-room P-LOD plan on Via dell'Abbondanza. */
export function drawThermopolium(m: CitySolids, map: CityMap, b: MapBuilding, home?: string): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const plan = pompeiiHouse(b);
  if (plan) {
    const ownerId = m.faces.at(-1)?.owner ?? home ?? null;
    for (const face of pompeiiHouseMesh(plan, false).faces) {
      m.surface(face.points.map((p) => housePoint(plan, b.base, p)), face.paint, ownerId, face.figure, face.shade);
    }
    return GROUND_Y + b.base + (plan.height + 1.2) / CITY_UNIT;
  }
  const h = 2.35;
  prism(m, outer, base, base + 0.12, C.travertine);
  prism(m, outer, base + 0.12, base + 1.0, C.pompeianRed);
  prism(m, outer, base + 1.0, base + 0.12 + h, C.ochre);
  ridgeRoof(m, outer, base + 0.12 + h, 0.66, C.terracotta, C.plaster, C.terracottaDark);
  return base + 0.12 + h + 0.66;
}
