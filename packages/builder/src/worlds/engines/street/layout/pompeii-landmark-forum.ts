// Bespoke Forum-district landmarks of Pompeii AD 79, built on the shared ancient orders & landmark kits
// and seated on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { withBuildingFinishes } from "./ancient-finishes.ts";
import { ancientColumn, ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { capitolArches } from "./pompeii-landmark-square.ts";
import { HALL_WALL_DEPTH, hallShell, type HallWall } from "./pompeii-hall-walls.ts";
import { inscribedRect } from "./pompeii-landmark-district.ts";
import { landmarkPen } from "./pompeii-sacred-pens.ts";
import { drawPlacements } from "./pompeii-sacred-placement.ts";
import { apolloCourtPlacements } from "./pompeii-sacred-sites.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

export const JUPITER_TOP = 7.2;
export const BASILICA_TOP = 6.5;
export const APOLLO_TOP = 5.8;
export const EUMACHIA_TOP = 5.2;
export const MACELLUM_TOP = 5.1;
export const CURIA_TOP = 4.9;

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

/** A long wall as a slab standing inside the footprint with its outer face on the wall plane. */
const wallSlab = (m: CitySolids, f: LandmarkFrame, w: HallWall, y: number, h: number, depth: number, col: string): void =>
  boxAt(m, f, (w.u0 + w.u1) / 2, y, w.v - w.side * (depth / 2), w.u1 - w.u0, h, depth, col);

const pedRoof = (m: CitySolids, f: LandmarkFrame, u: number, eave: number, v: number, l: number, rise: number, w: number, gable: string): number =>
  ancientPedimentRoof(m, subRect(f, u - l / 2, u + l / 2, v - w / 2, v + w / 2), eave, rise, {
    roof: C.terracotta, rib: C.terracottaDark, gable, tympanum: C.travertine,
  });

/** Temple of Jupiter (Capitolium, VII.8.1): 37 m x 17 m podium, Forum steps, hexastyle Corinthian pronaos & arches. */
export function drawTempleOfJupiter(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.96, wid = f.halfV * 1.96;
  const southSign = f.u[1] >= 0 ? 1 : -1;
  const podiumH = 1.28, colH = 3.25, cellaU = len * 0.50;

  boxAt(m, f, -southSign * len * 0.08, base, 0, len * 0.82, podiumH, wid * 0.94, C.travertine);
  boxAt(m, f, -southSign * len * 0.08, base + podiumH - 0.14, 0, len * 0.86, 0.15, wid * 0.98, C.marble);
  // Southern intermediate altar landing, twin flanking lower stairs and unified upper stair (Mau ch. VIII).
  const midH = podiumH * 0.54;
  const altarU = southSign * len * 0.39, stairFootU = southSign * len * 0.48, upperTopU = southSign * len * 0.30;
  boxAt(m, f, altarU, base, 0, len * 0.12, midH, wid * 0.42, C.travertine);
  boxAt(m, f, altarU, base + midH, 0, 1.5 / M, 0.22 / M, 2.0 / M, C.travertine);
  boxAt(m, f, altarU, base + midH + 0.22 / M, 0, 1.15 / M, 0.92 / M, 1.65 / M, C.marble);
  boxAt(m, f, altarU, base + midH + 1.14 / M, 0, 1.32 / M, 0.16 / M, 1.84 / M, C.marbleShade);
  for (let s = 0; s < 5; s++) {
    const t = (s + 0.5) / 5, stepH = midH * ((s + 1) / 5);
    const lowU = stairFootU + (altarU - southSign * len * 0.02 - stairFootU) * t;
    const lowLen = Math.abs(altarU - southSign * len * 0.02 - stairFootU) / 5 + 0.02;
    for (const side of [-1, 1] as const) {
      boxAt(m, f, lowU, base, side * wid * 0.33, lowLen, stepH, wid * 0.24, C.marbleShade);
    }
    const hiU = altarU - southSign * len * 0.02 + (upperTopU - (altarU - southSign * len * 0.02)) * t;
    const hiLen = Math.abs(upperTopU - (altarU - southSign * len * 0.02)) / 5 + 0.02;
    boxAt(m, f, hiU, base, 0, hiLen, midH + (podiumH - midH) * ((s + 1) / 5), wid * 0.86, C.marble);
  }
  // Hollow cella in warm cream intonaco with Pompeian-red dado, open monumental doorway and interior Triad base.
  const cellaCenter = -southSign * (len * 0.19), cellaW = wid * 0.76, wallT = 0.45 / M, dadoH = 1.45 / M;
  const frontWallU = cellaCenter + southSign * cellaU * 0.48, rearWallU = cellaCenter - southSign * cellaU * 0.49;
  const doorW = wid * 0.32, pierW = Math.max(0.4, (cellaW - doorW) / 2), doorH = colH * 0.76;
  boxAt(m, f, cellaCenter, base + podiumH, 0, cellaU - 0.15, 0.04, cellaW - 0.2, C.marbleShade);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, cellaCenter, base + podiumH, side * cellaW * 0.48, cellaU, dadoH, wallT, C.pompeianRed);
    boxAt(m, f, cellaCenter, base + podiumH + dadoH, side * cellaW * 0.48, cellaU, colH - dadoH, wallT, C.plaster);
    const pierV = side * (doorW / 2 + pierW / 2);
    boxAt(m, f, frontWallU, base + podiumH, pierV, wallT, dadoH, pierW, C.pompeianRed);
    boxAt(m, f, frontWallU, base + podiumH + dadoH, pierV, wallT, colH - dadoH, pierW, C.plaster);
    boxAt(m, f, frontWallU, base + podiumH, side * (doorW / 2 + 0.08), wallT + 0.06, doorH, 0.16, C.marble);
    boxAt(m, f, frontWallU - southSign * 0.32, base + podiumH + 0.02, side * (doorW / 2 - 0.06), 0.56, doorH * 0.94, 0.06, C.timber);
    ancientColumnRow(m, f.at(cellaCenter + southSign * cellaU * 0.32, side * cellaW * 0.31), f.at(cellaCenter - southSign * cellaU * 0.24, side * cellaW * 0.31), 4, base + podiumH, colH * 0.92, 0.13, "ionic", C.marble, C.marbleShade, f.yaw);
  }
  boxAt(m, f, frontWallU, base + podiumH, 0, wallT + 0.1, 0.05, doorW + 0.12, C.marbleShade);
  boxAt(m, f, frontWallU, base + podiumH + doorH, 0, wallT + 0.06, colH - doorH, doorW + 0.28, C.marble);
  boxAt(m, f, rearWallU, base + podiumH, 0, 0.52 / M, dadoH, cellaW, C.pompeianRed);
  boxAt(m, f, rearWallU, base + podiumH + dadoH, 0, 0.48 / M, colH - dadoH, cellaW, C.plaster);
  boxAt(m, f, cellaCenter - southSign * cellaU * 0.31, base + podiumH + 0.04, 0, 2.2 / M, 1.35 / M, cellaW * 0.64, C.marble);
  // Hexastyle Corinthian front pronaos (6 across front + 3 deep flanks).
  const frontU = southSign * (len * 0.28), backFlankU = southSign * (len * 0.08);
  ancientColumnRow(m, f.at(frontU, -wid * 0.40), f.at(frontU, wid * 0.40), 6, base + podiumH, colH, 0.21, "corinthian", C.marble, C.marbleShade, f.yaw);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(backFlankU, side * wid * 0.40), f.at(frontU, side * wid * 0.40), 3, base + podiumH, colH, 0.21, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  const eave = base + podiumH + colH;
  boxAt(m, f, -southSign * len * 0.06, eave, 0, len * 0.82, 0.44, wid * 0.90, C.marble);
  const top = pedRoof(m, f, -southSign * len * 0.06, eave + 0.44, 0, len * 0.84, 1.42, wid * 0.92, C.marble);
  withBuildingFinishes(m, map.city, "VII.8.arch-ne", () => capitolArches(m, map));
  return top;
}

/** Basilica of Pompeii (VIII.1.1): 55 m x 24 m judicial hall + eastern chalcidicum, 12-bay perimeter & clerestory nave. */
export function drawBasilica(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  // The hall stands on its two real long walls and the band between them that is solid footprint end to end.
  const { lo, hi, cu, cv, len, wid } = hallShell(f, outer, HALL_WALL_DEPTH.basilica);
  const wallH = 3.4, clearH = 1.18;
  prism(m, outer, base, base + 0.36, C.tuff, C.travertine);
  boxAt(m, f, cu, base + 0.36, cv, len, 0.72, wid, C.tuff);
  boxAt(m, f, cu, base + 1.08, cv, len, wallH - 0.72, wid, C.plaster);
  for (const w of [lo, hi]) {
    wallSlab(m, f, w, base + 0.36, wallH, HALL_WALL_DEPTH.basilica, C.plaster);
    ancientColumnRow(m, f.at(cu - len * 0.45, w.v - w.side * 0.2), f.at(cu + len * 0.45, w.v - w.side * 0.2), 12, base + 0.36, wallH, 0.21, "ionic", C.brick, C.travertine, f.yaw);
  }
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  ancientColumnRow(m, f.at(cu + eastSign * (len * 0.49), cv - wid * 0.4), f.at(cu + eastSign * (len * 0.49), cv + wid * 0.4), 5, base + 0.36, wallH, 0.22, "ionic", C.marble, C.marbleShade, f.yaw);
  const eave = base + 0.36 + wallH;
  boxAt(m, f, cu, eave, cv, len, 0.22, wid, C.terracotta);
  boxAt(m, f, cu - eastSign * len * 0.04, eave + 0.22, cv, len * 0.84, clearH, wid * 0.58, C.plaster);
  return pedRoof(m, f, cu - eastSign * len * 0.04, eave + 0.22 + clearH, cv, len * 0.86, 1.32, wid * 0.62, C.marble);
}

/** Temple of Apollo (VII.7.32): colonnaded 55 m x 35 m temenos sanctuary with central peripteral podium temple. */
export function drawTempleOfApollo(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.12);
  const portH = 2.15, portD = Math.min(2.2, wid * 0.16);
  prism(m, outer, base, base + 0.14, C.tuff, C.travertine);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, cu, base + 0.14, cv + side * (wid / 2 - 0.2), len, portH, 0.36, C.plaster);
    boxAt(m, f, cu, base + 0.14 + portH, cv + side * (wid / 2 - portD / 2), len, 0.22, portD, C.terracotta);
    ancientColumnRow(m, f.at(cu - len * 0.42, cv + side * (wid / 2 - portD + 0.2)), f.at(cu + len * 0.42, cv + side * (wid / 2 - portD + 0.2)), 9, base + 0.14, portH, 0.14, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    boxAt(m, f, cu + end * (len / 2 - 0.2), base + 0.14, cv, 0.36, portH, wid, C.plaster);
    boxAt(m, f, cu + end * (len / 2 - portD / 2), base + 0.14 + portH, cv, portD, 0.22, wid, C.terracotta);
    ancientColumnRow(m, f.at(cu + end * (len / 2 - portD + 0.2), cv - wid * 0.36), f.at(cu + end * (len / 2 - portD + 0.2), cv + wid * 0.36), 6, base + 0.14, portH, 0.14, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  // Central peripteral Temple of Apollo on its high podium (south-facing steps, hexastyle Ionic colonnade, open cella doorway).
  const tLen = Math.min(len * 0.44, 9.6), tWid = Math.min(wid * 0.44, 6.4);
  const southSign = f.u[1] >= 0 ? 1 : -1;
  const podH = 1.05, colH = 2.65, tCenterU = cu - southSign * len * 0.05, stairRun = 1.35;
  boxAt(m, f, tCenterU, base + 0.14, cv, tLen, podH - 0.06, tWid, C.travertine);
  boxAt(m, f, tCenterU, base + 0.14 + podH - 0.06, cv, tLen + 0.12, 0.06, tWid + 0.12, C.marble);
  const stairFootU = tCenterU + southSign * (tLen * 0.5 + stairRun);
  for (let s = 0; s < 8; s++) {
    const t = (s + 0.5) / 8;
    const su = stairFootU + (tCenterU + southSign * tLen * 0.5 - stairFootU) * t;
    boxAt(m, f, su, base + 0.14, cv, stairRun / 8 + 0.02, podH * ((s + 1) / 8), tWid * 0.72, C.marbleShade);
  }
  const cellaC = cu - southSign * len * 0.09, cellaL = tLen * 0.52, cellaW = tWid * 0.62, wallT = 0.38 / M;
  const frontWallU = cellaC + southSign * cellaL * 0.48, doorW = 2.8 / M, pierW = Math.max(0.35, (cellaW - doorW) / 2), doorH = colH * 0.76;
  boxAt(m, f, cellaC, base + 0.14 + podH, cv, cellaL - 0.12, 0.04, cellaW - 0.12, C.marbleShade);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, cellaC, base + 0.14 + podH, cv + side * cellaW * 0.48, cellaL, colH, wallT, C.ochre);
    boxAt(m, f, frontWallU, base + 0.14 + podH, cv + side * (doorW / 2 + pierW / 2), wallT, colH, pierW, C.ochre);
    boxAt(m, f, frontWallU, base + 0.14 + podH, cv + side * (doorW / 2 + 0.07), wallT + 0.04, doorH, 0.14, C.marble);
  }
  boxAt(m, f, cellaC - southSign * cellaL * 0.48, base + 0.14 + podH, cv, wallT, colH, cellaW, C.ochre);
  boxAt(m, f, frontWallU, base + 0.14 + podH, cv, wallT + 0.08, 0.05, doorW + 0.12, C.marbleShade);
  boxAt(m, f, frontWallU, base + 0.14 + podH + doorH, cv, wallT + 0.04, colH - doorH, doorW + 0.24, C.marble);
  boxAt(m, f, cellaC - southSign * cellaL * 0.24, base + 0.14 + podH + 0.04, cv, 1.6 / M, 1.15 / M, 2.2 / M, C.marble);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(tCenterU - tLen * 0.44, cv + side * tWid * 0.44), f.at(tCenterU + tLen * 0.44, cv + side * tWid * 0.44), 8, base + 0.14 + podH, colH, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    ancientColumnRow(m, f.at(tCenterU + end * tLen * 0.44, cv - tWid * 0.44), f.at(tCenterU + end * tLen * 0.44, cv + tWid * 0.44), 6, base + 0.14 + podH, colH, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  const top = pedRoof(m, f, tCenterU, base + 0.14 + podH + colH, cv, tLen + 0.2, 1.05, tWid + 0.2, C.marble);
  // Inscribed Luna marble sacrificial altar south of the stair foot and marble Ionic sundial column.
  const altarU = stairFootU + southSign * 1.45;
  boxAt(m, f, altarU, base + 0.14, cv, 1.5 / M, 0.22 / M, 2.0 / M, C.travertine);
  boxAt(m, f, altarU, base + 0.14 + 0.22 / M, cv, 1.15 / M, 0.92 / M, 1.65 / M, C.marble);
  boxAt(m, f, altarU, base + 0.14 + 1.14 / M, cv, 1.32 / M, 0.16 / M, 1.84 / M, C.marbleShade);
  const sundialAt = f.at(stairFootU + southSign * 0.65, cv - wid * 0.18);
  ancientColumn(m, sundialAt[0], base + 0.14, sundialAt[1], 0.28 / M, 3.2 / M, "ionic", C.marble, C.marbleShade, f.yaw);
  boxAt(m, f, stairFootU + southSign * 0.65, base + 0.14 + 3.2 / M, cv - wid * 0.18, 0.65 / M, 0.38 / M, 0.65 / M, C.marble);
  // Statues on the colonnade step, from the sacred records (positions inferred, see pompeii-sacred-sites.ts).
  const colAbsV = (wid / 2 - portD + 0.2) * M;
  drawPlacements(landmarkPen(m, f, cu, cv, base + 0.14), apolloCourtPlacements({ lenM: len * M, colAbsV, south: southSign, east: f.v[0] >= 0 ? 1 : -1 }));
  return top;
}

/** Building of Eumachia (VII.9.1): monumental fullers' guild hall with chalcidicum, colonnaded court & apse. */
export function drawEumachia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  // The long walls and the end blocks follow the footprint ring, so painted walls and fixtures agree with the shell.
  const { lo, hi, u0, u1, cv, wid } = hallShell(f, outer, HALL_WALL_DEPTH.eumachia);
  const h = 3.15, wing = HALL_WALL_DEPTH.eumachia, proj = 0.7;
  prism(m, outer, base, base + 0.14, C.tuff, C.travertine);
  for (const w of [lo, hi]) {
    const mid = (w.u0 + w.u1) / 2, span = w.u1 - w.u0, row = w.v - w.side * (wing + 0.18);
    boxAt(m, f, mid, base + 0.14, w.v - w.side * (wing / 2), span, h, wing, C.brick);
    boxAt(m, f, mid, base + 0.14 + h, w.v - w.side * (wing / 2), span, 0.22, wing, C.terracotta);
    ancientColumnRow(m, f.at(mid - span * 0.36, row), f.at(mid + span * 0.36, row), 8, base + 0.14, h * 0.9, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  // West and east end blocks; the west one stays proj behind the band edge so its chalcidicum wings stay inside.
  const westSign = f.u[0] <= 0 ? 1 : -1;
  const westEdge = westSign < 0 ? u0 + proj : u1 - proj, eastEdge = westSign < 0 ? u1 : u0;
  boxAt(m, f, westEdge - westSign * (wing / 2), base + 0.14, cv, wing, h + 0.55, wid, C.marble);
  boxAt(m, f, westEdge - westSign * (wing / 2), base + 0.69 + h, cv, wing, 0.24, wid, C.terracotta);
  // Projecting north and south chalcidicum wings flanking the recessed Forum portal.
  for (const [vLo, vHi, depth] of [[lo.v, 2.05, 0.64], [4.35, hi.v, 0.48]] as const) {
    const pu = westEdge + westSign * (depth * 0.5), pv = (vLo + vHi) * 0.5, pw = vHi - vLo;
    boxAt(m, f, pu, base + 0.14, pv, depth + 0.12, h + 0.55, pw, C.marble);
    boxAt(m, f, pu, base + 0.69 + h, pv, depth + 0.12, 0.24, pw, C.terracotta);
  }
  ancientColumnRow(m, f.at(westEdge - westSign * 0.12, cv - wid * 0.42), f.at(westEdge - westSign * 0.12, cv + wid * 0.42), 7, base + 0.14, h, 0.17, "doric", C.marble, C.marbleShade, f.yaw);
  boxAt(m, f, eastEdge + westSign * (wing / 2), base + 0.14, cv, wing, h + 0.35, wid, C.brick);
  boxAt(m, f, eastEdge + westSign * (wing + 0.35), base + 0.14, cv, 1.2, h + 0.2, wid * 0.34, C.marble);
  boxAt(m, f, eastEdge + westSign * (wing / 2), base + 0.49 + h, cv, wing, 0.22, wid, C.terracotta);
  return base + h + 1.1;
}

/** Macellum (VII.9.8): central food market with tabernae porticoes and 12-columned tholos fish pavilion. */
export function drawMacellum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  // The north and south ranges stand on the footprint's real north and south walls (the south edge is notched).
  const { lo, hi, u0, u1, cu, cv, len, wid } = hallShell(f, outer, HALL_WALL_DEPTH.macellum);
  const h = 2.65, shopD = HALL_WALL_DEPTH.macellum;
  prism(m, outer, base, base + 0.12, C.tuff, C.travertine);
  for (const w of [lo, hi]) {
    const mid = (w.u0 + w.u1) / 2, span = w.u1 - w.u0, wing = w.v - w.side * (shopD / 2), inner = w.v - w.side * (shopD + 0.2);
    boxAt(m, f, mid, base + 0.12, wing, span, h, shopD, w.side < 0 ? C.ochre : C.pompeianRed);
    boxAt(m, f, mid, base + 0.12 + h, wing, span + 0.12, 0.22, shopD + 0.16, C.terracotta);
    ancientColumnRow(m, f.at(mid - span * 0.36, inner), f.at(mid + span * 0.36, inner), 8, base + 0.12, h * 0.9, 0.13, "tuscan", C.marble, C.marbleShade, f.yaw);
  }
  const eastSign = f.u[0] >= 0 ? 1 : -1, eastU = eastSign > 0 ? u1 : u0;
  boxAt(m, f, eastU - eastSign * shopD * 0.6, base + 0.12, cv, shopD * 1.2, h + 0.7, wid * 0.94, C.brick);
  boxAt(m, f, eastU - eastSign * shopD * 0.6, base + 0.82 + h, cv, shopD * 1.3, 0.24, wid * 0.96, C.terracotta);
  // Central 12-columned tholos fish pavilion with conical terracotta roof.
  const r = Math.min(2.65, Math.min(len, wid) * 0.20), tH = 2.55;
  const [tx, tz] = f.at(cu, cv);
  lathe(m, tx, tz, [[r, base + 0.12], [r, base + 0.42], [0, base + 0.42]], 12, C.marble);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const [cx, cz] = f.at(cu + Math.cos(a) * r * 0.86, cv + Math.sin(a) * r * 0.86);
    ancientColumn(m, cx, base + 0.42, cz, 0.13, tH, "tuscan", C.marble, C.marbleShade, a);
  }
  lathe(m, tx, tz, [[r * 1.08, base + 0.42 + tH], [r * 0.54, base + 0.42 + tH + 0.72], [0, base + 0.42 + tH + 1.32]], 12, C.terracotta);
  return base + tH + 1.85;
}
