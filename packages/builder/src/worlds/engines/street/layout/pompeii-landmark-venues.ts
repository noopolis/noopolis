// Bespoke spectacle, bath and sanctuary landmarks of Pompeii AD 79, built on the shared ancient orders &
// landmark kits and seated cleanly on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import { inFootprint, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, prism, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import { drawPalaestraPlaneTrees, drawQuadriporticusGallery } from "./pompeii-palaestra-interiors.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import { THEATRE_REACH } from "./pompeii-theatre-ad79.ts";
import type { Point2 } from "./street-path-types.ts";

export { AMPHITHEATRE_TOP, drawAmphitheatre } from "./pompeii-landmark-amphitheatre.ts";
export { drawLargeTheatre } from "./pompeii-theatre-ad79.ts";
export const PALAESTRA_TOP = 3.6;
export const THEATRE_TOP = THEATRE_REACH;
export const ODEON_TOP = 5.4;
export const QUADRIPORTICUS_TOP = 4.0;
export const BATHS_TOP = 5.2;

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

const pedRoof = (m: CitySolids, f: LandmarkFrame, u: number, eave: number, v: number, l: number, rise: number, w: number, gable: string): number =>
  ancientPedimentRoof(m, subRect(f, u - l / 2, u + l / 2, v - w / 2, v + w / 2), eave, rise, {
    roof: C.terracotta, rib: C.terracottaDark, gable, tympanum: C.travertine,
  });

function inwardWing(
  m: CitySolids,
  a: Point2,
  b: Point2,
  inN: Point2,
  y: number,
  h: number,
  wallT: number,
  wallCol: string,
  portD?: number,
  cols?: number,
): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1) return;
  const u: Point2 = [dx / len, dz / len];
  const quad = (d0: number, d1: number): Point2[] => [
    [a[0] + inN[0] * d0, a[1] + inN[1] * d0],
    [b[0] + inN[0] * d0, b[1] + inN[1] * d0],
    [b[0] + inN[0] * d1, b[1] + inN[1] * d1],
    [a[0] + inN[0] * d1, a[1] + inN[1] * d1],
  ];
  prism(m, quad(0.02, 0.02 + wallT), y, y + h + (portD ? 0.45 : 0.6), wallCol, C.travertine);
  if (!portD || !cols) return;
  prism(m, quad(0.02, portD), y + h, y + h + 0.22, C.terracottaDark, C.terracotta);
  const pad = Math.min(portD, len * 0.14);
  const p0: Point2 = [a[0] + u[0] * pad + inN[0] * (portD - 0.22), a[1] + u[1] * pad + inN[1] * (portD - 0.22)];
  const p1: Point2 = [b[0] - u[0] * pad + inN[0] * (portD - 0.22), b[1] - u[1] * pad + inN[1] * (portD - 0.22)];
  ancientColumnRow(m, p0, p1, cols, y, h, 0.15, "ionic", C.marble, C.marbleShade);
}
/** Palaestra Grande (II.7.9): vast 141 m x 130 m colonnaded exercise ground beside the Amphitheatre. */
export function drawPalaestraGrande(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.08, C.tuff, C.garden);
  const y = base + 0.08, h = 2.45, portD = 2.4;
  // Surveyed P-LOD perimeter runs: North, West (2 runs flanking west entrance), angled SE city wall, and blank East wall.
  const runs: readonly { a: Point2; b: Point2; portico: boolean; cols: number }[] = [
    { a: [150.9, -0.4], b: [188.0, -23.9], portico: true, cols: 16 },
    { a: [179.9, 48.2], b: [169.1, 30.8], portico: true, cols: 8 },
    { a: [164.2, 22.8], b: [151.1, 1.4], portico: true, cols: 9 },
    { a: [208.0, 35.1], b: [182.6, 56.1], portico: true, cols: 12 },
    { a: [188.6, -23.9], b: [219.4, 25.4], portico: false, cols: 0 },
    { a: [219.4, 25.4], b: [208.3, 34.8], portico: false, cols: 0 },
  ];
  for (const run of runs) {
    const dx = run.b[0] - run.a[0], dz = run.b[1] - run.a[1], len = Math.hypot(dx, dz);
    let inN: Point2 = [-dz / len, dx / len];
    const mid: Point2 = [(run.a[0] + run.b[0]) / 2, (run.a[1] + run.b[1]) / 2];
    if (!inFootprint([mid[0] + inN[0] * 0.8, mid[1] + inN[1] * 0.8], [outer])) inN = [-inN[0], -inN[1]];
    inwardWing(m, run.a, run.b, inN, y, h, run.portico ? 0.44 : 0.48, run.portico ? C.tuff : C.tuffDark, run.portico ? portD : undefined, run.cols);
  }
  // Central open-air swimming pool (Natatio, OSM/surveyed basin inside the palaestra courtyard).
  const natOuter: readonly Point2[] = [[177.5, 12.1], [188.9, 4.8], [193.8, 12.5], [182.4, 19.8]];
  const natCx = (177.5 + 188.9 + 193.8 + 182.4) / 4, natCz = (12.1 + 4.8 + 12.5 + 19.8) / 4;
  const natWater: Point2[] = natOuter.map(([x, z]) => [natCx + (x - natCx) * 0.9, natCz + (z - natCz) * 0.9]);
  prism(m, natOuter, y, y + 0.16, C.marble, C.marbleShade);
  prism(m, natWater, y + 0.16, y + 0.2, C.marbleShade, C.water);
  drawPalaestraPlaneTrees(m, outer, y);
  return y + h + 0.72;
}

/** Odeon / Theatrum Tectum (VIII.7.17): 28 m x 28 m roofed acoustic theatre beside the Large Theatre. */
export function drawOdeon(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b), h = 3.55;
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.3, C.tuff);
  prism(m, outer, base + 0.3, base + 0.3 + h, C.plaster, C.marble);
  ridgeRoof(m, outer, base + 0.3 + h, 1.18, C.terracotta, C.marbleShade, C.terracottaDark);
  return base + 0.3 + h + 1.18;
}

/** Quadriporticus of the Theatres (VIII.7.16): 74-column colonnaded courtyard converted into Gladiators' Barracks. */
export function drawQuadriporticus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.1, C.tuff, C.arenaSand);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const y = base + 0.1, h = 2.45, wing = Math.min(2.4, Math.min(len, wid) * 0.2);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, cu, y, cv + side * (wid / 2 - wing / 2), len, h, wing, C.ochre);
    boxAt(m, f, cu, y + h, cv + side * (wid / 2 - wing / 2), len, 0.22, wing, C.terracotta);
    ancientColumnRow(m, f.at(cu - len * 0.42, cv + side * (wid / 2 - wing - 0.16)), f.at(cu + len * 0.42, cv + side * (wid / 2 - wing - 0.16)), 12, y, h * 0.92, 0.14, "doric", C.marble, C.marbleShade, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    boxAt(m, f, cu + end * (len / 2 - wing / 2), y, cv, wing, h, wid, C.ochre);
    boxAt(m, f, cu + end * (len / 2 - wing / 2), y + h, cv, wing, 0.22, wid, C.terracotta);
    ancientColumnRow(m, f.at(cu + end * (len / 2 - wing - 0.16), cv - wid * 0.38), f.at(cu + end * (len / 2 - wing - 0.16), cv + wid * 0.38), 8, y, h * 0.92, 0.14, "doric", C.marble, C.marbleShade, f.yaw);
  }
  drawQuadriporticusGallery(m, map, b);
  return y + h + 0.35;
}

/** Generic Roman Thermae fallback: colonnaded palaestra, vaulted bath wing & frigidarium dome strictly inside footprint. */
export function drawThermae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.12, C.tuff, C.travertine);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const y = base + 0.12, suiteH = 3.15;
  boxAt(m, f, cu - len * 0.22, y, cv, len * 0.46, 0.04, wid * 0.76, C.arenaSand);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, cu - len * 0.22, y, cv + side * (wid * 0.44), len * 0.52, 2.15, wid * 0.12, C.plaster);
    boxAt(m, f, cu - len * 0.22, y + 2.15, cv + side * (wid * 0.42), len * 0.52, 0.2, wid * 0.14, C.terracotta);
    ancientColumnRow(m, f.at(cu - len * 0.44, cv + side * (wid * 0.34)), f.at(cu - len * 0.02, cv + side * (wid * 0.34)), 6, y, 2.05, 0.14, "doric", C.marble, C.marbleShade, f.yaw);
  }
  boxAt(m, f, cu + len * 0.24, y, cv, len * 0.48, suiteH, wid * 0.94, C.ochre);
  pedRoof(m, f, cu + len * 0.24, y + suiteH, cv, len * 0.48, 0.92, wid * 0.94, C.plaster);
  const [dx, dz] = f.at(cu + len * 0.22, cv - wid * 0.16);
  m.crown(dx, y + suiteH + 0.2, dz, Math.min(2.2, wid * 0.22), 1.35, C.terracottaDark);
  boxAt(m, f, cu - len * 0.45, y, cv, len * 0.1, 2.35, wid * 0.94, C.pompeianRed);
  boxAt(m, f, cu - len * 0.45, y + 2.35, cv, len * 0.1, 0.2, wid * 0.94, C.terracotta);
  return y + suiteH + 1.55;
}
