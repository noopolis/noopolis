// Bespoke spectacle, bath and sanctuary landmarks of Pompeii AD 79, built on the shared ancient orders &
// landmark kits and seated cleanly on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import { inFootprint, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { edgesOf, landmarkBaseY, landmarkFrame, prism, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const AMPHITHEATRE_TOP = 7.4;
export const PALAESTRA_TOP = 3.6;
export const THEATRE_TOP = 6.2;
export const ODEON_TOP = 5.4;
export const QUADRIPORTICUS_TOP = 4.0;
export const ISIS_TOP = 4.6;
export const BATHS_TOP = 5.2;

const pt3 = (f: LandmarkFrame, u: number, y: number, v: number): Point3 => {
  const [x, z] = f.at(u, v);
  return [x, y, z];
};

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

const pedRoof = (m: CitySolids, f: LandmarkFrame, u: number, eave: number, v: number, l: number, rise: number, w: number, gable: string): number =>
  ancientPedimentRoof(m, subRect(f, u - l / 2, u + l / 2, v - w / 2, v + w / 2), eave, rise, {
    roof: C.terracotta, rib: C.terracottaDark, gable, tympanum: C.travertine,
  });

function ellipseWall(
  m: CitySolids,
  f: LandmarkFrame,
  y0: number,
  y1: number,
  ru0: number,
  rv0: number,
  ru1: number,
  rv1: number,
  color: string,
  segments = 32,
): void {
  for (let i = 0; i < segments; i++) {
    const a0 = (i * Math.PI * 2) / segments, a1 = ((i + 1) * Math.PI * 2) / segments;
    const p0 = pt3(f, Math.cos(a0) * ru0, y0, Math.sin(a0) * rv0);
    const p1 = pt3(f, Math.cos(a1) * ru0, y0, Math.sin(a1) * rv0);
    const q1 = pt3(f, Math.cos(a1) * ru1, y1, Math.sin(a1) * rv1);
    const q0 = pt3(f, Math.cos(a0) * ru1, y1, Math.sin(a0) * rv1);
    m.face([p0, p1, q1, q0], color, 0.82 + 0.18 * Math.cos(a0 - 0.8));
  }
}

/** Amphitheatre of Pompeii (II.6.1): 135 m x 104 m oldest surviving stone Roman amphitheatre (~20,000 seats). */
export function drawAmphitheatre(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const ru = f.halfU * 0.96, rv = f.halfV * 0.96, wallH = 5.6, segs = 32;

  ellipseWall(m, f, base, base + wallH, ru, rv, ru * 0.99, rv * 0.99, C.travertine, segs);
  ellipseWall(m, f, base + wallH, base + wallH + 0.35, ru * 1.01, rv * 1.01, ru * 0.96, rv * 0.96, C.marble, segs);
  for (let i = 0; i < segs; i++) {
    const a0 = ((i + 0.2) * Math.PI * 2) / segs, a1 = ((i + 0.8) * Math.PI * 2) / segs;
    m.face([
      pt3(f, Math.cos(a0) * (ru + 0.08), base + 0.45, Math.sin(a0) * (rv + 0.08)),
      pt3(f, Math.cos(a1) * (ru + 0.08), base + 0.45, Math.sin(a1) * (rv + 0.08)),
      pt3(f, Math.cos(a1) * (ru + 0.08), base + wallH * 0.62, Math.sin(a1) * (rv + 0.08)),
      pt3(f, Math.cos(a0) * (ru + 0.08), base + wallH * 0.62, Math.sin(a0) * (rv + 0.08)),
    ], i % 4 === 0 ? C.shade : C.tuffDark, 0.84);
  }
  const tiers: readonly [number, number, string][] = [
    [0.95, 5.6, C.limestone],
    [0.78, 4.1, C.travertine],
    [0.64, 2.5, C.limestone],
    [0.52, 1.15, C.marbleShade],
  ];
  for (let t = 0; t + 1 < tiers.length; t++) {
    const [r0, h0, col] = tiers[t]!, [r1, h1] = tiers[t + 1]!;
    ellipseWall(m, f, base + h0, base + h1, ru * r0, rv * r0, ru * r1, rv * r1, col, segs);
  }
  ellipseWall(m, f, base + 1.15, base + 0.14, ru * 0.52, rv * 0.52, ru * 0.50, rv * 0.50, C.pompeianRed, segs);
  m.oval(f.cx, base + 0.14, f.cz, ru * 0.51, rv * 0.51, C.arenaSand, segs);
  // Iconic twin external double staircases on the west facade (attested in the AD 59 Riot fresco).
  const westSign = f.v[0] <= 0 ? 1 : -1;
  for (const uOff of [-ru * 0.42, ru * 0.42]) {
    boxAt(m, f, uOff, base, westSign * (rv + 0.92), 4.2, wallH * 0.82, 1.5, C.tuff);
    boxAt(m, f, uOff, base + wallH * 0.82, westSign * (rv + 0.92), 4.4, 0.22, 1.65, C.marble);
  }
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16;
    boxAt(m, f, Math.cos(a) * ru * 0.97, base + wallH + 0.35, Math.sin(a) * rv * 0.97, 0.16, 1.15, 0.16, C.timber);
  }
  return base + wallH + 1.55;
}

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
  return y + h + 0.72;
}

/** Large Theatre (VIII.7.20): 60 m semicircular marble cavea built into the southern hillside + tall scaenae frons. */
export function drawLargeTheatre(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + 0.12, C.tuff, C.travertine);
  const y = base + 0.12, caveaH = 4.6, segs = 16;
  // Align scaenae frons to the actual straight SE stage edge of the surveyed footprint.
  const edges = edgesOf(outer);
  const se = edges.reduce((best, e) => (e.length > best.length ? e : best), edges[0]!);
  const u = se.u, inN: Point2 = [-se.n[0], -se.n[1]];
  const yaw = Math.atan2(u[1], u[0]);
  const mid: Point2 = [(se.a[0] + se.b[0]) / 2, (se.a[1] + se.b[1]) / 2];
  const atSE = (su: number, sv: number): Point2 => [mid[0] + u[0] * su + inN[0] * sv, mid[1] + u[1] * su + inN[1] * sv];
  const ptSE = (su: number, py: number, sv: number): Point3 => { const [x, z] = atSE(su, sv); return [x, py, z]; };

  // Scaenae frons backdrop wall and wooden pulpitum stage inset strictly along the straight SE edge.
  const stageLen = se.length * 0.9;
  const [fx, fz] = atSE(0, 0.85);
  m.box(fx, y, fz, stageLen, caveaH + 0.45, 1.35, C.brick, yaw);
  m.box(fx, y + caveaH + 0.45, fz, stageLen, 0.3, 1.45, C.terracotta, yaw);
  const [sx, sz] = atSE(0, 2.55);
  m.box(sx, y, sz, stageLen * 0.94, 0.65, 1.9, C.wood, yaw);

  // Fit the semicircular marble orchestra & 4-tier cavea strictly inside the surveyed curved footprint.
  const orgU = -2.2, orgV = 3.8;
  const [ox, oz] = atSE(orgU, orgV);
  const rayMax = (ang: number): number => {
    const du = Math.cos(ang), dv = Math.sin(ang);
    let lo = 0, hi = 18;
    for (let k = 0; k < 12; k++) {
      const r = (lo + hi) / 2;
      if (inFootprint(atSE(orgU + du * r, orgV + dv * r), [outer])) lo = r;
      else hi = r;
    }
    return Math.max(2.5, lo - 0.12);
  };
  let rMax = 14;
  for (let i = 0; i <= segs; i++) rMax = Math.min(rMax, rayMax((i * Math.PI) / segs));
  const tiers: readonly [number, number, string][] = [
    [1.0, caveaH, C.travertine],
    [0.78, caveaH * 0.68, C.marble],
    [0.56, caveaH * 0.36, C.marbleShade],
    [0.36, 0.38, C.marble],
  ];
  for (let i = 0; i < segs; i++) {
    const a0 = (i * Math.PI) / segs, a1 = ((i + 1) * Math.PI) / segs;
    const u0 = Math.cos(a0), v0 = Math.sin(a0), u1 = Math.cos(a1), v1 = Math.sin(a1);
    m.face([
      ptSE(orgU + u0 * rMax, y, orgV + v0 * rMax),
      ptSE(orgU + u1 * rMax, y, orgV + v1 * rMax),
      ptSE(orgU + u1 * rMax, y + caveaH, orgV + v1 * rMax),
      ptSE(orgU + u0 * rMax, y + caveaH, orgV + v0 * rMax),
    ], C.tuff, 0.85 + 0.12 * Math.cos(a0));
    for (let t = 0; t + 1 < tiers.length; t++) {
      const [r0, h0, col] = tiers[t]!, [r1, h1] = tiers[t + 1]!;
      m.face([
        ptSE(orgU + u0 * rMax * r0, y + h0, orgV + v0 * rMax * r0),
        ptSE(orgU + u1 * rMax * r0, y + h0, orgV + v1 * rMax * r0),
        ptSE(orgU + u1 * rMax * r1, y + h1, orgV + v1 * rMax * r1),
        ptSE(orgU + u0 * rMax * r1, y + h1, orgV + v0 * rMax * r1),
      ], col, 0.92 - t * 0.04);
    }
  }
  m.oval(ox, y + 0.16, oz, rMax * 0.36, rMax * 0.32, C.marble, 14);
  return y + caveaH + 0.85;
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
  return y + h + 0.35;
}

/** Temple of Isis (VIII.7.28): walled Pompeian-red stucco sanctuary with tetrastyle temple and purgatorium shrine. */
export function drawTempleOfIsis(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, wallH = 2.05, portD = Math.min(1.6, wid * 0.2);
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.travertine);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, 0, base + 0.12, side * (wid / 2 - 0.18), len, wallH, 0.36, C.pompeianRed);
    boxAt(m, f, 0, base + 0.12 + wallH, side * (wid / 2 - portD / 2), len, 0.18, portD, C.terracotta);
  }
  for (const end of [-1, 1] as const) boxAt(m, f, end * (len / 2 - 0.18), base + 0.12, 0, 0.36, wallH, wid, C.pompeianRed);
  const tLen = len * 0.36, tWid = wid * 0.38;
  boxAt(m, f, -len * 0.05, base + 0.12, 0, tLen, 0.85, tWid, C.marble);
  boxAt(m, f, -len * 0.12, base + 0.97, 0, tLen * 0.56, 2.05, tWid * 0.72, C.plaster);
  ancientColumnRow(m, f.at(-len * 0.05 + tLen * 0.42, -tWid * 0.38), f.at(-len * 0.05 + tLen * 0.42, tWid * 0.38), 4, base + 0.97, 2.05, 0.14, "corinthian", C.marble, C.marbleShade, f.yaw);
  const top = pedRoof(m, f, -len * 0.05, base + 3.02, 0, tLen + 0.14, 0.82, tWid + 0.14, C.marble);
  boxAt(m, f, len * 0.26, base + 0.12, wid * 0.22, 1.35, 1.65, 1.15, C.plaster);
  return top;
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
