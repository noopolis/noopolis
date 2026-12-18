// Domestic, hydraulic, commercial and fortification landmarks of Pompeii AD 79, built on the shared ancient
// orders & landmark kits and seated on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

export const FAUN_TOP = 3.6;
export const CASTELLUM_TOP = 4.2;
export const WORKSHOP_TOP = 3.2;
export const GATE_TOP = 4.5;

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

const pedRoof = (m: CitySolids, f: LandmarkFrame, u: number, eave: number, v: number, l: number, rise: number, w: number, gable: string): number =>
  ancientPedimentRoof(m, subRect(f, u - l / 2, u + l / 2, v - w / 2, v + w / 2), eave, rise, {
    roof: C.terracotta, rib: C.terracottaDark, gable, tympanum: C.travertine,
  });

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
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 3.15;
  boxAt(m, f, 0, base, 0, len + 0.2, 0.24, wid + 0.2, C.tuff);
  boxAt(m, f, 0, base + 0.24, 0, len, h, wid, C.brick);
  const southSign = f.v[1] >= 0 ? 1 : -1;
  for (const frac of [-0.28, 0, 0.28]) {
    boxAt(m, f, frac * len, base + 0.55, southSign * (wid * 0.5 + 0.04), len * 0.18, h * 0.62, 0.12, C.shade);
    boxAt(m, f, frac * len, base + 0.55 + h * 0.62, southSign * (wid * 0.5 + 0.06), len * 0.22, 0.16, 0.16, C.travertine);
  }
  m.crown(f.cx, base + 0.24 + h, f.cz, Math.min(len, wid) * 0.42, 0.72, C.terracotta);
  return base + h + 1.05;
}

/** Bakery of Modestus (VII.1.36): pistrinum with courtyard, rotary lava mills and domed brick bread oven. */
export function drawBakery(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 2.35;
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.tuff);
  boxAt(m, f, -len * 0.2, base + 0.12, 0, len * 0.58, h, wid * 0.94, C.ochre);
  pedRoof(m, f, -len * 0.2, base + 0.12 + h, 0, len * 0.58, 0.65, wid * 0.94, C.plaster);
  boxAt(m, f, len * 0.3, base + 0.12, 0, len * 0.36, 1.55, wid * 0.92, C.brick);
  const [ox, oz] = f.at(len * 0.34, 0);
  m.crown(ox, base + 1.67, oz, Math.min(1.15, wid * 0.28), 0.92, C.brickDark);
  return base + h + 0.85;
}

/** Fullonica of Stephanus (I.6.7): two-storey fullery with upper pergula drying terrace on Via dell'Abbondanza. */
export function drawFullonica(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 2.55;
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.travertine);
  boxAt(m, f, 0, base + 0.12, 0, len, 0.85, wid, C.pompeianRed);
  boxAt(m, f, 0, base + 0.97, 0, len, h - 0.85, wid, C.plaster);
  return pedRoof(m, f, 0, base + 0.12 + h, 0, len, 0.68, wid, C.plaster);
}

/** Thermopolium of Vetutius Placidus (I.8.8): vivid Via dell'Abbondanza street eatery with portico counter. */
export function drawThermopolium(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 2.35;
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.travertine);
  boxAt(m, f, 0, base + 0.12, 0, len, 0.88, wid, C.pompeianRed);
  boxAt(m, f, 0, base + 1.0, 0, len, h - 0.88, wid, C.ochre);
  return pedRoof(m, f, 0, base + 0.12 + h, 0, len, 0.66, wid, C.plaster);
}

/** Vaulted Roman City Gate (Porta Marina, Ercolano, Vesuvio, Nola, Sarno, Nocera, Stabia): twin bastions & arch. */
export function drawCityGate(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const pierW = len * 0.28, clearH = 2.2, atticH = 1.65;
  for (const side of [-1, 1] as const) {
    boxAt(m, f, side * (len / 2 - pierW / 2), base, 0, pierW, clearH + atticH, wid, C.tuff);
    boxAt(m, f, side * (len / 2 - pierW / 2), base + clearH + atticH, 0, pierW + 0.16, 0.22, wid + 0.16, C.travertine);
  }
  boxAt(m, f, 0, base + clearH, 0, len - pierW * 1.4, atticH, wid * 0.92, C.tuff);
  boxAt(m, f, 0, base + clearH + atticH, 0, len + 0.12, 0.24, wid + 0.12, C.travertine);
  for (const uFrac of [-0.36, -0.12, 0.12, 0.36]) {
    boxAt(m, f, uFrac * len, base + clearH + atticH + 0.24, wid * 0.42, 0.45, 0.42, 0.24, C.tuffDark);
    boxAt(m, f, uFrac * len, base + clearH + atticH + 0.24, -wid * 0.42, 0.45, 0.42, 0.24, C.tuffDark);
  }
  return base + clearH + atticH + 0.72;
}
