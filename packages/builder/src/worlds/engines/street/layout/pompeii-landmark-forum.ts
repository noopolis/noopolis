// Bespoke Forum-district landmarks of Pompeii AD 79, built on the shared ancient orders & landmark kits
// and seated on Pompeii's DEM terrain via landmarkBaseY + retainingPlinth.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { landmarkBaseY, landmarkFrame, lathe, retainingPlinth, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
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
  // Southern altar platform and twin flanking monumental stairs descending onto the Forum plaza.
  boxAt(m, f, southSign * len * 0.36, base, 0, len * 0.16, podiumH * 0.62, wid * 0.44, C.travertine);
  for (let s = 0; s < 6; s++) {
    const frac = s / 6;
    boxAt(m, f, southSign * (len * 0.34 + frac * len * 0.15), base, 0, len * 0.036, podiumH * (1 - frac * 0.88), wid * 0.88, C.marbleShade);
  }
  // Cella in warm cream intonaco with Pompeian-red lower dado.
  const cellaCenter = -southSign * (len * 0.19);
  boxAt(m, f, cellaCenter, base + podiumH, 0, cellaU, 0.62, wid * 0.78, C.pompeianRed);
  boxAt(m, f, cellaCenter, base + podiumH + 0.62, 0, cellaU, colH - 0.62, wid * 0.78, C.plaster);
  // Hexastyle Corinthian front pronaos (6 across front + 3 deep flanks).
  const frontU = southSign * (len * 0.28), backFlankU = southSign * (len * 0.08);
  ancientColumnRow(m, f.at(frontU, -wid * 0.40), f.at(frontU, wid * 0.40), 6, base + podiumH, colH, 0.21, "corinthian", C.marble, C.marbleShade, f.yaw);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(backFlankU, side * wid * 0.40), f.at(frontU, side * wid * 0.40), 3, base + podiumH, colH, 0.21, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  const eave = base + podiumH + colH;
  boxAt(m, f, -southSign * len * 0.06, eave, 0, len * 0.82, 0.44, wid * 0.90, C.marble);
  const top = pedRoof(m, f, -southSign * len * 0.06, eave + 0.44, 0, len * 0.84, 1.42, wid * 0.92, C.marble);
  // Flanking brick/marble honorific arches on either side of the Capitolium (Arch of Germanicus / Nero).
  for (const side of [-1, 1] as const) {
    const av = side * (wid * 0.64), au = -southSign * len * 0.14;
    boxAt(m, f, au, base, av - 0.62, 1.12, 2.75, 0.52, C.marble);
    boxAt(m, f, au, base, av + 0.62, 1.12, 2.75, 0.52, C.marble);
    boxAt(m, f, au, base + 2.45, av, 1.22, 0.88, 1.88, C.travertine);
    boxAt(m, f, au, base + 3.33, av, 1.32, 0.18, 2.02, C.marble);
  }
  return top;
}

/** Basilica of Pompeii (VIII.1.1): 55 m x 24 m judicial hall + eastern chalcidicum, 12-bay perimeter & clerestory nave. */
export function drawBasilica(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const wallH = 3.4, clearH = 1.18;
  boxAt(m, f, 0, base, 0, len + 0.32, 0.36, wid + 0.32, C.travertine);
  boxAt(m, f, 0, base + 0.36, 0, len, 0.72, wid, C.tuff);
  boxAt(m, f, 0, base + 1.08, 0, len, wallH - 0.72, wid, C.plaster);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-len * 0.45, side * (wid * 0.5 + 0.08)), f.at(len * 0.45, side * (wid * 0.5 + 0.08)), 12, base + 0.36, wallH, 0.16, "ionic", C.travertine, C.marble, f.yaw);
  }
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  ancientColumnRow(m, f.at(eastSign * (len * 0.49), -wid * 0.4), f.at(eastSign * (len * 0.49), wid * 0.4), 5, base + 0.36, wallH, 0.21, "ionic", C.marble, C.marbleShade, f.yaw);
  const eave = base + 0.36 + wallH;
  boxAt(m, f, 0, eave, 0, len + 0.36, 0.22, wid + 0.36, C.terracotta);
  boxAt(m, f, -eastSign * len * 0.04, eave + 0.22, 0, len * 0.84, clearH, wid * 0.58, C.plaster);
  return pedRoof(m, f, -eastSign * len * 0.04, eave + 0.22 + clearH, 0, len * 0.86, 1.32, wid * 0.62, C.marble);
}

/** Temple of Apollo (VII.7.32): colonnaded 55 m x 35 m temenos sanctuary with central peripteral podium temple. */
export function drawTempleOfApollo(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const portH = 2.15, portD = Math.min(2.2, wid * 0.16);
  boxAt(m, f, 0, base, 0, len, 0.14, wid, C.travertine);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, 0, base + 0.14, side * (wid / 2 - 0.2), len, portH, 0.36, C.plaster);
    boxAt(m, f, 0, base + 0.14 + portH, side * (wid / 2 - portD / 2), len, 0.22, portD, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.42, side * (wid / 2 - portD + 0.2)), f.at(len * 0.42, side * (wid / 2 - portD + 0.2)), 9, base + 0.14, portH, 0.14, "tuscan", C.marble, C.marbleShade, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    boxAt(m, f, end * (len / 2 - 0.2), base + 0.14, 0, 0.36, portH, wid, C.plaster);
    boxAt(m, f, end * (len / 2 - portD / 2), base + 0.14 + portH, 0, portD, 0.22, wid, C.terracotta);
    ancientColumnRow(m, f.at(end * (len / 2 - portD + 0.2), -wid * 0.36), f.at(end * (len / 2 - portD + 0.2), wid * 0.36), 6, base + 0.14, portH, 0.14, "tuscan", C.marble, C.marbleShade, f.yaw);
  }
  // Central peripteral Temple of Apollo on its high podium (south-facing steps + Ionic colonnade).
  const tLen = Math.min(len * 0.44, 9.6), tWid = Math.min(wid * 0.44, 6.4);
  const southSign = f.u[1] >= 0 ? 1 : -1;
  const podH = 1.05, colH = 2.65;
  boxAt(m, f, -southSign * len * 0.05, base + 0.14, 0, tLen, podH, tWid, C.travertine);
  boxAt(m, f, -southSign * len * 0.09, base + 0.14 + podH, 0, tLen * 0.52, colH, tWid * 0.62, C.ochre);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-southSign * len * 0.05 - tLen * 0.44, side * tWid * 0.44), f.at(-southSign * len * 0.05 + tLen * 0.44, side * tWid * 0.44), 6, base + 0.14 + podH, colH, 0.15, "ionic", C.marble, C.marbleShade, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    ancientColumnRow(m, f.at(-southSign * len * 0.05 + end * tLen * 0.44, -tWid * 0.44), f.at(-southSign * len * 0.05 + end * tLen * 0.44, tWid * 0.44), 5, base + 0.14 + podH, colH, 0.15, "ionic", C.marble, C.marbleShade, f.yaw);
  }
  const top = pedRoof(m, f, -southSign * len * 0.05, base + 0.14 + podH + colH, 0, tLen + 0.2, 1.05, tWid + 0.2, C.marble);
  boxAt(m, f, southSign * (len * 0.22), base + 0.14, 0, 1.25, 0.62, 0.85, C.marble);
  return top;
}

/** Building of Eumachia (VII.9.1): monumental fullers' guild hall with chalcidicum, colonnaded court & apse. */
export function drawEumachia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const h = 3.15, wing = Math.min(2.8, wid * 0.2);
  boxAt(m, f, 0, base, 0, len, 0.14, wid, C.travertine);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, 0, base + 0.14, side * (wid / 2 - wing / 2), len, h, wing, C.brick);
    boxAt(m, f, 0, base + 0.14 + h, side * (wid / 2 - wing / 2), len + 0.14, 0.22, wing + 0.16, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.36, side * (wid / 2 - wing - 0.18)), f.at(len * 0.36, side * (wid / 2 - wing - 0.18)), 8, base + 0.14, h * 0.9, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  const westSign = f.u[0] <= 0 ? 1 : -1;
  boxAt(m, f, westSign * (len / 2 - wing / 2), base + 0.14, 0, wing, h + 0.55, wid, C.marble);
  boxAt(m, f, westSign * (len / 2 - wing / 2), base + 0.69 + h, 0, wing + 0.2, 0.24, wid + 0.16, C.terracotta);
  ancientColumnRow(m, f.at(westSign * (len / 2 + 0.18), -wid * 0.42), f.at(westSign * (len / 2 + 0.18), wid * 0.42), 7, base + 0.14, h, 0.17, "corinthian", C.marble, C.marbleShade, f.yaw);
  boxAt(m, f, -westSign * (len / 2 - wing / 2), base + 0.14, 0, wing, h + 0.35, wid, C.brick);
  boxAt(m, f, -westSign * (len / 2 - wing - 0.35), base + 0.14, 0, 1.2, h + 0.2, wid * 0.34, C.marble);
  boxAt(m, f, -westSign * (len / 2 - wing / 2), base + 0.49 + h, 0, wing + 0.2, 0.22, wid + 0.16, C.terracotta);
  return base + h + 1.1;
}

/** Macellum (VII.9.8): central food market with tabernae porticoes and 12-columned tholos fish pavilion. */
export function drawMacellum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.94, wid = f.halfV * 1.94;
  const h = 2.65, shopD = Math.min(2.4, wid * 0.18);
  boxAt(m, f, 0, base, 0, len, 0.12, wid, C.travertine);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, 0, base + 0.12, side * (wid / 2 - shopD / 2), len, h, shopD, side < 0 ? C.ochre : C.pompeianRed);
    boxAt(m, f, 0, base + 0.12 + h, side * (wid / 2 - shopD / 2), len + 0.12, 0.22, shopD + 0.16, C.terracotta);
    ancientColumnRow(m, f.at(-len * 0.36, side * (wid / 2 - shopD - 0.2)), f.at(len * 0.36, side * (wid / 2 - shopD - 0.2)), 8, base + 0.12, h * 0.9, 0.13, "tuscan", C.marble, C.marbleShade, f.yaw);
  }
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  boxAt(m, f, eastSign * (len / 2 - shopD * 0.6), base + 0.12, 0, shopD * 1.2, h + 0.7, wid * 0.94, C.brick);
  boxAt(m, f, eastSign * (len / 2 - shopD * 0.6), base + 0.82 + h, 0, shopD * 1.3, 0.24, wid * 0.96, C.terracotta);
  // Central 12-columned tholos fish pavilion with conical terracotta roof.
  const r = Math.min(2.65, Math.min(len, wid) * 0.20), tH = 2.55;
  const [tx, tz] = f.at(0, 0);
  lathe(m, tx, tz, [[r, base + 0.12], [r, base + 0.42]], 12, C.marble);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    const [cx, cz] = f.at(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.86);
    m.box(cx, base + 0.42, cz, 0.24, tH, 0.24, C.marble, a);
  }
  lathe(m, tx, tz, [[r * 1.08, base + 0.42 + tH], [r * 0.54, base + 0.42 + tH + 0.72], [0, base + 0.42 + tH + 1.32]], 12, C.terracotta);
  return base + tH + 1.85;
}

/** Curia of Pompeii (VIII.2.6-10): municipal council hall closing the south end of the Forum. */
export function drawCuria(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  const len = f.halfU * 1.92, wid = f.halfV * 1.92, h = 3.2;
  boxAt(m, f, 0, base, 0, len + 0.2, 0.34, wid + 0.2, C.travertine);
  boxAt(m, f, 0, base + 0.34, 0, len, 0.72, wid, C.ochre);
  boxAt(m, f, 0, base + 1.06, 0, len, h - 0.72, wid, C.plaster);
  const northSign = f.v[1] <= 0 ? 1 : -1;
  ancientColumnRow(m, f.at(-len * 0.42, northSign * (wid * 0.5 + 0.32)), f.at(len * 0.42, northSign * (wid * 0.5 + 0.32)), 6, base + 0.34, h, 0.18, "corinthian", C.marble, C.marbleShade, f.yaw);
  boxAt(m, f, 0, base + 0.34 + h, northSign * (wid * 0.24), len + 0.2, 0.24, wid * 0.72, C.marble);
  return pedRoof(m, f, 0, base + 0.58 + h, 0, len + 0.2, 1.0, wid + 0.45, C.marble);
}
