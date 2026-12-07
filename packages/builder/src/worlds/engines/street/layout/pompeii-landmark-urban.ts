// Domestic, hydraulic, commercial and fortification landmarks of Pompeii AD 79, built on the shared ancient
// orders & landmark kits and seated on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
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

/** House of the Faun (VI.12.2): 2,930 m2 double-atrium, double-peristyle Samnite aristocratic domus with compluvium. */
export function drawHouseOfTheFaun(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 2.45;
  const southSign = f.u[1] >= 0 ? 1 : -1;
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.travertine);

  // Rear great peristyle garden (north half) with four-sided Doric colonnade and central garden lawn.
  const periU = -southSign * len * 0.22, periLen = len * 0.48, periW = wid * 0.92;
  boxAt(m, f, periU, base + 0.12, 0, periLen * 0.72, 0.06, periW * 0.7, C.garden);
  const wingD = Math.min(2.0, periW * 0.16);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, periU, base + 0.12, side * (periW / 2 - wingD / 2), periLen, h, wingD, C.plaster);
    boxAt(m, f, periU, base + 0.12 + h, side * (periW / 2 - wingD / 2), periLen + 0.1, 0.2, wingD + 0.16, C.terracotta);
    ancientColumnRow(m, f.at(periU - periLen * 0.42, side * (periW / 2 - wingD - 0.14)), f.at(periU + periLen * 0.42, side * (periW / 2 - wingD - 0.14)), 9, base + 0.12, h * 0.9, 0.13, "doric", C.marble, C.marbleShade, f.yaw);
  }
  boxAt(m, f, periU - southSign * (periLen / 2 - wingD / 2), base + 0.12, 0, wingD, h, periW, C.plaster);
  boxAt(m, f, periU - southSign * (periLen / 2 - wingD / 2), base + 0.12 + h, 0, wingD + 0.14, 0.2, periW + 0.1, C.terracotta);

  // Middle tablinum & Alexander Mosaic exedra dividing the atria from the great peristyle.
  const midU = southSign * len * 0.04;
  boxAt(m, f, midU, base + 0.12, 0, len * 0.14, h + 0.42, wid * 0.92, C.ochre);
  pedRoof(m, f, midU, base + 0.54 + h, 0, len * 0.15, 0.65, wid * 0.92, C.plaster);

  // Front Tuscan atrium block (south half) with genuine open-sky compluvium framing the marble impluvium.
  const atrU = southSign * len * 0.28, atrLen = len * 0.42, atrW = wid * 0.94;
  const roofBand = Math.min(2.2, atrW * 0.24);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, atrU, base + 0.12, side * (atrW / 2 - roofBand / 2), atrLen, h + 0.25, roofBand, C.plaster);
    boxAt(m, f, atrU, base + 0.37 + h, side * (atrW / 2 - roofBand / 2), atrLen + 0.1, 0.22, roofBand + 0.16, C.terracotta);
  }
  boxAt(m, f, atrU + southSign * (atrLen / 2 - roofBand / 2), base + 0.12, 0, roofBand, h + 0.25, atrW, C.tuff);
  boxAt(m, f, atrU + southSign * (atrLen / 2 - roofBand / 2), base + 0.37 + h, 0, roofBand + 0.14, 0.22, atrW + 0.1, C.terracotta);
  boxAt(m, f, atrU, base + 0.12, -wid * 0.08, atrLen * 0.32, 0.2, atrW * 0.24, C.marble);
  boxAt(m, f, atrU, base + 0.28, -wid * 0.08, atrLen * 0.26, 0.06, atrW * 0.18, C.water);
  boxAt(m, f, atrU, base + 0.3, -wid * 0.08, 0.32, 0.48, 0.32, C.bronze);
  return base + h + 1.25;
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
