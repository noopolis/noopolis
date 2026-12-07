// Bespoke spectacle, bath and sanctuary landmarks of Pompeii AD 79, built on the shared ancient orders &
// landmark kits and seated cleanly on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";
import type { Point3 } from "./street-path-types.ts";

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

/** Palaestra Grande (II.7.9): vast 141 m x 130 m colonnaded exercise ground beside the Amphitheatre. */
export function drawPalaestraGrande(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.96, wid = f.halfV * 1.96, h = 2.45, portD = 2.4;
  boxAt(m, f, 0, base, 0, len - 0.4, 0.08, wid - 0.4, C.garden);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, 0, base + 0.08, side * (wid / 2 - 0.22), len, h + 0.45, 0.44, C.tuff);
    boxAt(m, f, 0, base + 0.08 + h, side * (wid / 2 - portD / 2), len, 0.22, portD, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.46, side * (wid / 2 - portD + 0.22)), f.at(len * 0.46, side * (wid / 2 - portD + 0.22)), 16, base + 0.08, h, 0.15, "ionic", C.marble, C.marbleShade, f.yaw);
  }
  const westSign = f.u[0] <= 0 ? 1 : -1;
  boxAt(m, f, westSign * (len / 2 - 0.22), base + 0.08, 0, 0.44, h + 0.45, wid, C.tuff);
  boxAt(m, f, westSign * (len / 2 - portD / 2), base + 0.08 + h, 0, portD, 0.22, wid, C.terracotta);
  ancientColumnRow(m, f.at(westSign * (len / 2 - portD + 0.22), -wid * 0.44), f.at(westSign * (len / 2 - portD + 0.22), wid * 0.44), 14, base + 0.08, h, 0.15, "ionic", C.marble, C.marbleShade, f.yaw);
  boxAt(m, f, -westSign * (len / 2 - 0.24), base + 0.08, 0, 0.48, h + 0.6, wid, C.tuffDark);
  return base + h + 0.8;
}

/** Large Theatre (VIII.7.20): 60 m semicircular marble cavea built into the southern hillside + tall scaenae frons. */
export function drawLargeTheatre(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const southSign = f.v[1] >= 0 ? 1 : -1;
  const rMax = Math.min(len * 0.48, wid * 0.62), caveaH = 4.6, segs = 16;
  const orgV = southSign * (wid * 0.18);
  const tiers: readonly [number, number, string][] = [
    [1.0, caveaH, C.travertine],
    [0.78, caveaH * 0.68, C.marble],
    [0.56, caveaH * 0.36, C.marbleShade],
    [0.36, 0.38, C.marble],
  ];
  for (let i = 0; i < segs; i++) {
    const a0 = (i * Math.PI) / segs, a1 = ((i + 1) * Math.PI) / segs;
    const u0 = Math.cos(a0), v0 = -southSign * Math.sin(a0);
    const u1 = Math.cos(a1), v1 = -southSign * Math.sin(a1);
    m.face([
      pt3(f, u0 * rMax, base, orgV + v0 * rMax),
      pt3(f, u1 * rMax, base, orgV + v1 * rMax),
      pt3(f, u1 * rMax, base + caveaH, orgV + v1 * rMax),
      pt3(f, u0 * rMax, base + caveaH, orgV + v0 * rMax),
    ], C.tuff, 0.85 + 0.12 * Math.cos(a0));
    for (let t = 0; t + 1 < tiers.length; t++) {
      const [r0, h0, col] = tiers[t]!, [r1, h1] = tiers[t + 1]!;
      m.face([
        pt3(f, u0 * rMax * r0, base + h0, orgV + v0 * rMax * r0),
        pt3(f, u1 * rMax * r0, base + h0, orgV + v1 * rMax * r0),
        pt3(f, u1 * rMax * r1, base + h1, orgV + v1 * rMax * r1),
        pt3(f, u0 * rMax * r1, base + h1, orgV + v0 * rMax * r1),
      ], col, 0.92 - t * 0.04);
    }
  }
  const [ox, oz] = f.at(0, orgV);
  m.oval(ox, base + 0.16, oz, rMax * 0.36, rMax * 0.32, C.marble, 14);
  const stageV = orgV + southSign * (wid * 0.22);
  boxAt(m, f, 0, base, stageV, len * 0.88, 0.65, 2.2, C.wood);
  boxAt(m, f, 0, base, stageV + southSign * 1.4, len * 0.92, caveaH + 0.45, 1.45, C.brick);
  boxAt(m, f, 0, base + caveaH + 0.45, stageV + southSign * 1.4, len * 0.94, 0.32, 1.7, C.terracotta);
  return base + caveaH + 0.95;
}

/** Odeon / Theatrum Tectum (VIII.7.17): 28 m x 28 m roofed acoustic theatre beside the Large Theatre. */
export function drawOdeon(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 3.55;
  boxAt(m, f, 0, base, 0, len + 0.2, 0.3, wid + 0.2, C.tuff);
  boxAt(m, f, 0, base + 0.3, 0, len, h, wid, C.plaster);
  boxAt(m, f, 0, base + 0.3 + h, 0, len + 0.24, 0.22, wid + 0.24, C.marble);
  return pedRoof(m, f, 0, base + 0.52 + h, 0, len + 0.2, 1.18, wid + 0.2, C.marbleShade);
}

/** Quadriporticus of the Theatres (VIII.7.16): 74-column colonnaded courtyard converted into Gladiators' Barracks. */
export function drawQuadriporticus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, h = 2.45, wing = Math.min(2.6, Math.min(len, wid) * 0.2);
  boxAt(m, f, 0, base, 0, len - 0.3, 0.1, wid - 0.3, C.arenaSand);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, 0, base + 0.1, side * (wid / 2 - wing / 2), len, h, wing, C.ochre);
    boxAt(m, f, 0, base + 0.1 + h, side * (wid / 2 - wing / 2), len + 0.12, 0.22, wing + 0.18, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.42, side * (wid / 2 - wing - 0.16)), f.at(len * 0.42, side * (wid / 2 - wing - 0.16)), 12, base + 0.1, h * 0.92, 0.14, "doric", C.marble, C.marbleShade, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    boxAt(m, f, end * (len / 2 - wing / 2), base + 0.1, 0, wing, h, wid, C.ochre);
    boxAt(m, f, end * (len / 2 - wing / 2), base + 0.1 + h, 0, wing + 0.18, 0.22, wid + 0.12, C.terracotta);
    ancientColumnRow(m, f.at(end * (len / 2 - wing - 0.16), -wid * 0.38), f.at(end * (len / 2 - wing - 0.16), wid * 0.38), 8, base + 0.1, h * 0.92, 0.14, "doric", C.marble, C.marbleShade, f.yaw);
  }
  return base + h + 0.45;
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

/** Stabian Baths (VII.1.8) & Forum Baths (VII.5.2): colonnaded palaestra, vaulted bath wing & frigidarium dome. */
export function drawThermae(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94, suiteH = 3.15;
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.travertine);
  boxAt(m, f, -len * 0.22, base + 0.12, 0, len * 0.46, 0.04, wid * 0.76, C.arenaSand);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, -len * 0.22, base + 0.12, side * (wid * 0.44), len * 0.52, 2.15, wid * 0.12, C.plaster);
    boxAt(m, f, -len * 0.22, base + 2.27, side * (wid * 0.42), len * 0.54, 0.2, wid * 0.16, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.44, side * (wid * 0.34)), f.at(-len * 0.02, side * (wid * 0.34)), 6, base + 0.12, 2.05, 0.14, "doric", C.marble, C.marbleShade, f.yaw);
  }
  boxAt(m, f, len * 0.24, base + 0.12, 0, len * 0.48, suiteH, wid * 0.94, C.ochre);
  pedRoof(m, f, len * 0.24, base + 0.12 + suiteH, 0, len * 0.48, 0.92, wid * 0.94, C.plaster);
  const [dx, dz] = f.at(len * 0.22, -wid * 0.16);
  m.crown(dx, base + 0.12 + suiteH + 0.2, dz, Math.min(2.2, wid * 0.22), 1.35, C.terracottaDark);
  boxAt(m, f, -len * 0.46, base + 0.12, 0, len * 0.1, 2.35, wid * 0.94, C.pompeianRed);
  boxAt(m, f, -len * 0.46, base + 2.47, 0, len * 0.12, 0.2, wid * 0.96, C.terracotta);
  return base + suiteH + 1.65;
}
