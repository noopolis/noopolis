// Five additional district monumental landmarks of Pompeii AD 79 built on the shared ancient kits
// (ancient-temple, ancient-baths, ancient-orders, ancient-frame) and seated on DEM terrain.
import { citySolids, inFootprint, orientedBox, toPlan, type CitySolids, type FloorFixtures, type Material, type PlaceFrame } from "../../../shared/layout/index.ts";
import { bathRoom, type BathRoom } from "./ancient-baths.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { ancientColumn, ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-orders.ts";
import { ancientAltar, ancientTemple } from "./ancient-temple.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import { landmarkBaseY, landmarkFrame, lathe, prism, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { romanStaffRooms, room } from "./city-map-rooms.ts";
import { arenaFixtures, templeFixtures, thermaeFixtures } from "./pompeii-landmark-interiors.ts";
import { POMPEII_LM as C, POMPEII_LOOK as look, pompeiiBathsFinish, pompeiiCivicFinish } from "./skin-pompeii-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";
import type { StreetRoom } from "./street-scene.ts";

const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

function axisOf(b: MapBuilding): { axis: Point2; width: number } {
  const { u, lo, hi } = orientedBox(b.rings[0] ?? []);
  return { axis: u, width: Math.max(2, hi[1] - lo[1]) };
}

const boxAt = (m: CitySolids, f: LandmarkFrame, u: number, y: number, v: number, l: number, h: number, w: number, col: string): void => {
  const [x, z] = f.at(u, v);
  m.box(x, y, z, l, h, w, col, f.yaw);
};

const pedRoof = (m: CitySolids, f: LandmarkFrame, u: number, eave: number, v: number, l: number, rise: number, w: number, gable: string): number =>
  ancientPedimentRoof(m, subRect(f, u - l / 2, u + l / 2, v - w / 2, v + w / 2), eave, rise, {
    roof: C.terracotta, rib: C.terracottaDark, gable, tympanum: C.travertine,
  });

function basePlinth(m: CitySolids, map: CityMap, b: MapBuilding, pad = 0.12): number {
  const outer = b.rings[0] ?? [], base = landmarkBaseY(map, b);
  retainingPlinth(m, map, outer, base, C.tuff);
  prism(m, outer, base, base + pad, C.tuff, C.travertine);
  return base + pad;
}

/** Finds a maximal axis-aligned rectangle [cu, cv, len, wid] strictly inside `ring` in frame `f` (with margin). */
export function inscribedRect(f: LandmarkFrame, ring: readonly Point2[], margin = 0.25): { cu: number; cv: number; len: number; wid: number } {
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of ring) {
    const dx = p[0] - f.cx, dz = p[1] - f.cz;
    const u = dx * f.u[0] + dz * f.u[1], v = dx * f.v[0] + dz * f.v[1];
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  if (!Number.isFinite(minU)) { minU = -f.halfU; maxU = f.halfU; minV = -f.halfV; maxV = f.halfV; }
  const nu = 28, nv = 28;
  const us = Array.from({ length: nu }, (_, i) => minU + ((i + 0.5) / nu) * (maxU - minU));
  const vs = Array.from({ length: nv }, (_, i) => minV + ((i + 0.5) / nv) * (maxV - minV));
  const ok = Array.from({ length: nv }, (_, iv) => us.map((u) => inFootprint(f.at(u, vs[iv]!), [ring])));
  let bestArea = 0, best: [number, number, number, number] = [0, nu - 1, 0, nv - 1];
  for (let r0 = 0; r0 < nv; r0++) {
    const colOk = new Array<boolean>(nu).fill(true);
    for (let r1 = r0; r1 < nv; r1++) {
      let run = 0;
      for (let c = 0; c < nu; c++) {
        colOk[c] = colOk[c]! && ok[r1]![c]!;
        run = colOk[c] ? run + 1 : 0;
        const area = run * (r1 - r0 + 1);
        if (area > bestArea) { bestArea = area; best = [c - run + 1, c, r0, r1]; }
      }
    }
  }
  let [u0, u1, v0, v1] = [us[best[0]]!, us[best[1]]!, vs[best[2]]!, vs[best[3]]!];
  const expand = (inside: number, limit: number, check: (val: number) => boolean): number => {
    let lo = inside, hi = limit;
    for (let i = 0; i < 10; i++) {
      const mid = (lo + hi) * 0.5;
      if (check(mid)) lo = mid; else hi = mid;
    }
    return lo;
  };
  const okU = (u: number): boolean => Array.from({ length: 17 }, (_, k) => v0 + ((v1 - v0) * k) / 16).every((v) => inFootprint(f.at(u, v), [ring]));
  const okV = (v: number): boolean => Array.from({ length: 17 }, (_, k) => u0 + ((u1 - u0) * k) / 16).every((u) => inFootprint(f.at(u, v), [ring]));
  u0 = expand(u0, minU, okU) + margin;
  u1 = expand(u1, maxU, okU) - margin;
  v0 = expand(v0, minV, okV) + margin;
  v1 = expand(v1, maxV, okV) - margin;
  return { cu: (u0 + u1) / 2, cv: (v0 + v1) / 2, len: Math.max(2, u1 - u0), wid: Math.max(2, v1 - v0) };
}

/** Temple of Venus (VIII.1.3, P-LOD r8-i1-p3): terraced sanctuary above Porta Marina; superstructure restored for AD 79. */
export function drawTempleOfVenus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b, 0.14);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.35);
  const portH = 2.45, portD = 2.1;
  // South faces the Bay of Naples (+z in scene coords).
  const southSign = f.u[1] >= 0 ? 1 : -1;
  // North, east and west Corinthian porticoes around the open sanctuary court; south edge stays an open sea terrace.
  for (const side of [-1, 1] as const) {
    const vWall = cv + side * (wid / 2 - 0.18), vRoof = cv + side * (wid / 2 - portD / 2), vCol = cv + side * (wid / 2 - portD + 0.22);
    boxAt(m, f, cu, y, vWall, len, 0.55, 0.36, C.pompeianRed);
    boxAt(m, f, cu, y + 0.55, vWall, len, portH - 0.55, 0.36, C.plaster);
    boxAt(m, f, cu, y + portH, vRoof, len, 0.22, portD, C.terracotta);
    ancientColumnRow(m, f.at(cu - len * 0.44, vCol), f.at(cu + len * 0.44, vCol), 12, y, portH, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  }
  const northU = cu - southSign * (len / 2 - 0.18);
  boxAt(m, f, northU, y, cv, 0.36, 0.55, wid, C.pompeianRed);
  boxAt(m, f, northU, y + 0.55, cv, 0.36, portH - 0.55, wid, C.plaster);
  boxAt(m, f, cu - southSign * (len / 2 - portD / 2), y + portH, cv, portD, 0.22, wid, C.terracotta);
  ancientColumnRow(m, f.at(cu - southSign * (len / 2 - portD + 0.22), cv - wid * 0.4), f.at(cu - southSign * (len / 2 - portD + 0.22), cv + wid * 0.4),
    10, y, portH, 0.15, "corinthian", C.marble, C.marbleShade, f.yaw);
  // Low travertine balustrade along the south cliff overlooking the sea.
  boxAt(m, f, cu + southSign * (len / 2 - 0.2), y, cv, 0.35, 0.42, wid * 0.94, C.travertine);
  // Central south-facing hexastyle Corinthian podium temple (ancientTemple runs +u from foot of stair to back of cella).
  const templeYaw = f.yaw + (southSign > 0 ? Math.PI : 0);
  const foot = f.at(cu + southSign * (len * 0.22), cv);
  const tf = ancientFrame(m, foot, y, templeYaw);
  const top = ancientTemple(tf, {
    stair: 5.4, length: 26.5, width: 14.4, podium: 2.5, porch: 6.2, height: 7.2, order: "corinthian", columns: 6,
  }, look);
  ancientAltar(tf, -4.6, 0, 0, look);
  return top;
}

/** Central Baths (IX.4.5, P-LOD r9-i4-p5): Flavian palaestra, natatio and vaulted east bath suite (reconstructed roofs). */
export function drawCentralBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.35);
  // +eastSign points toward the NE/E vaulted bath wing (spaces 8-13, 20); -eastSign is the SW palaestra (space 2).
  const eastSign = f.u[0] >= 0 ? 1 : -1;
  const palU = cu - eastSign * len * 0.2, palLen = len * 0.54, palW = wid * 0.72;
  boxAt(m, f, palU, y, cv, palLen, 0.04, palW, C.arenaSand);
  // Rectangular natatio swimming pool in the western palaestra court.
  boxAt(m, f, palU - eastSign * palLen * 0.06, y + 0.04, cv, palLen * 0.34, 0.14, palW * 0.38, C.marble);
  boxAt(m, f, palU - eastSign * palLen * 0.06, y + 0.16, cv, palLen * 0.29, 0.04, palW * 0.32, C.water);
  // Street-front taberna ranges on SW (Via Stabiana) and NW/SE flanks framing the palaestra portico.
  const tabD = Math.min(2.2, wid * 0.13), tabH = 2.25;
  boxAt(m, f, cu - eastSign * (len / 2 - tabD / 2), y, cv, tabD, tabH, wid * 0.94, C.brick);
  boxAt(m, f, cu - eastSign * (len / 2 - tabD / 2), y + tabH, cv, tabD + 0.1, 0.22, wid * 0.96, C.terracotta);
  const sideU0 = cu - eastSign * (len / 2);
  const sideLen = Math.min(palLen + tabD, len * 0.62);
  const sideU = sideU0 + eastSign * (sideLen / 2);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, sideU, y, cv + side * (wid / 2 - tabD / 2), sideLen, tabH, tabD, C.ochre);
    boxAt(m, f, sideU, y + tabH, cv + side * (wid / 2 - tabD / 2), sideLen + 0.08, 0.22, tabD + 0.1, C.terracotta);
    ancientColumnRow(m, f.at(palU - palLen * 0.42, cv + side * (wid / 2 - tabD - 0.32)),
      f.at(palU + palLen * 0.42, cv + side * (wid / 2 - tabD - 0.32)), 9, y, tabH * 0.92, 0.14, "doric", C.travertine, C.marble, f.yaw);
  }
  // East axial vaulted bath halls (spaces 8, 9, 10, 12/13 caldarium) and detached domed laconicum rotunda (space 11).
  const bathU = cu + eastSign * len * 0.17, bathLen = len * 0.30, suiteH = 3.55;
  boxAt(m, f, bathU, y, cv, bathLen, 0.65, wid * 0.86, C.brick);
  boxAt(m, f, bathU, y + 0.65, cv, bathLen, suiteH - 0.65, wid * 0.86, C.plaster);
  const top = pedRoof(m, f, bathU, y + suiteH, cv, bathLen + 0.08, 0.95, wid * 0.88, C.plaster);
  // Domed circular laconicum (space 11) set in its own east bay strictly clear of the gabled bath roof.
  const lr = Math.min(1.4, wid * 0.09);
  const [lx, lz] = f.at(bathU + eastSign * (bathLen / 2 + lr + 0.32), cv - wid * 0.04);
  lathe(m, lx, lz, [[lr, y], [lr, y + 0.65]], 14, C.brick);
  lathe(m, lx, lz, [[lr, y + 0.65], [lr, y + 2.85]], 14, C.plaster);
  lathe(m, lx, lz, [[lr * 1.04, y + 2.85], [lr * 0.9, y + 3.25], [lr * 0.52, y + 3.68], [0, y + 3.98]], 14, C.terracottaDark);
  // East perimeter wall enclosing service court (space 20).
  boxAt(m, f, cu + eastSign * (len / 2 - 0.22), y, cv, 0.42, 2.2, wid * 0.9, C.brick);
  return Math.max(top, y + 4.1);
}

/** Balneae et palaestra (VIII.2.23, P-LOD r8-i2-p23): southern cliff-terrace baths with colonnaded court and vaulted halls. */
export function drawPalaestraBaths(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.3);
  const portH = 2.15, bathH = 2.85;
  // North half (lower z) is the palaestra court (spaces f, fprime); south half (higher z) holds the cliff bath rooms (m, n, o).
  const southSign = f.u[1] >= 0 ? 1 : -1;
  const courtU = cu - southSign * len * 0.22, courtLen = len * 0.46, portD = Math.min(1.4, wid * 0.18);
  boxAt(m, f, courtU, y, cv, courtLen, 0.04, wid * 0.84, C.arenaSand);
  for (const side of [-1, 1] as const) {
    boxAt(m, f, courtU, y, cv + side * (wid / 2 - 0.18), courtLen, portH, 0.34, C.plaster);
    boxAt(m, f, courtU, y + portH, cv + side * (wid / 2 - portD / 2), courtLen, 0.2, portD, C.terracotta);
    ancientColumnRow(m, f.at(courtU - courtLen * 0.4, cv + side * (wid / 2 - portD + 0.2)),
      f.at(courtU + courtLen * 0.4, cv + side * (wid / 2 - portD + 0.2)), 5, y, portH * 0.92, 0.13, "doric", C.limestone, C.marbleShade, f.yaw);
  }
  boxAt(m, f, cu - southSign * (len / 2 - 0.18), y, cv, 0.34, portH, wid, C.plaster);
  boxAt(m, f, cu - southSign * (len / 2 - portD / 2), y + portH, cv, portD, 0.2, wid, C.terracotta);
  // Southern bath wing split into gabled tepidarium/caldarium hall and separate domed frigidarium rotunda (zero roof overlap).
  const suiteU = cu + southSign * len * 0.24, suiteLen = len * 0.48;
  const hallW = wid * 0.58, hallV = cv - wid * 0.17;
  boxAt(m, f, suiteU, y, hallV, suiteLen, 0.55, hallW, C.pompeianRed);
  boxAt(m, f, suiteU, y + 0.55, hallV, suiteLen, bathH - 0.55, hallW, C.ochre);
  const top = pedRoof(m, f, suiteU, y + bathH, hallV, suiteLen + 0.08, 0.72, hallW + 0.06, C.plaster);
  const domeR = Math.min(1.05, wid * 0.145);
  const [dx, dz] = f.at(suiteU, cv + wid * 0.31);
  lathe(m, dx, dz, [[domeR, y], [domeR, y + 0.55]], 12, C.pompeianRed);
  lathe(m, dx, dz, [[domeR, y + 0.55], [domeR, y + bathH]], 12, C.ochre);
  lathe(m, dx, dz, [[domeR * 1.04, y + bathH], [domeR * 0.88, y + bathH + 0.36], [domeR * 0.5, y + bathH + 0.72], [0, y + bathH + 0.95]], 12, C.terracottaDark);
  return Math.max(top, y + bathH + 1.0);
}

/** Samnite Palaestra / Area et porticus of Vibius Vinicus (VIII.7.29, P-LOD r8-i7-p29): 3-sided Doric colonnade & west rooms. */
export function drawSamnitePalaestra(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y = basePlinth(m, map, b);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const portH = 2.05, portD = Math.min(1.35, wid * 0.22);
  // West rooms (spaces 2-5) occupy the western ~4.5 m end (-westSign -> -x).
  const westSign = f.u[0] <= 0 ? 1 : -1;
  const roomLen = Math.min(2.1, len * 0.22);
  const yardU = cu - westSign * (roomLen * 0.48), yardLen = len - roomLen;
  boxAt(m, f, yardU, y, cv, yardLen * 0.88, 0.04, wid * 0.78, C.arenaSand);
  // Three-sided Doric portico around the athletic court (north, east, south).
  for (const side of [-1, 1] as const) {
    boxAt(m, f, yardU, y, cv + side * (wid / 2 - 0.16), yardLen, portH, 0.3, C.plaster);
    boxAt(m, f, yardU, y + portH, cv + side * (wid / 2 - portD / 2), yardLen, 0.18, portD, C.terracotta);
    ancientColumnRow(m, f.at(yardU - yardLen * 0.42, cv + side * (wid / 2 - portD + 0.18)),
      f.at(yardU + yardLen * 0.42, cv + side * (wid / 2 - portD + 0.18)), 8, y, portH * 0.92, 0.12, "doric", C.limestone, C.marbleShade, f.yaw);
  }
  const eastU = cu - westSign * (len / 2 - 0.16);
  boxAt(m, f, eastU, y, cv, 0.3, portH, wid, C.plaster);
  boxAt(m, f, cu - westSign * (len / 2 - portD / 2), y + portH, cv, portD, 0.18, wid, C.terracotta);
  ancientColumnRow(m, f.at(cu - westSign * (len / 2 - portD + 0.18), cv - wid * 0.34),
    f.at(cu - westSign * (len / 2 - portD + 0.18), cv + wid * 0.34), 5, y, portH * 0.92, 0.12, "doric", C.limestone, C.marbleShade, f.yaw);
  // West dressing rooms and exedra (spaces 2-5).
  const westU = cu + westSign * (len / 2 - roomLen / 2);
  boxAt(m, f, westU, y, cv, roomLen, 0.5, wid * 0.94, C.pompeianRed);
  boxAt(m, f, westU, y + 0.5, cv, roomLen, portH + 0.1, wid * 0.94, C.plaster);
  const top = pedRoof(m, f, westU, y + portH + 0.6, cv, roomLen + 0.08, 0.52, wid * 0.96, C.plaster);
  // Stepped honorific podium on the south side of the yard.
  const southV = cv + (f.v[1] >= 0 ? 1 : -1) * (wid * 0.24);
  boxAt(m, f, yardU, y + 0.04, southV, 1.35, 0.35, 0.85, C.travertine);
  boxAt(m, f, yardU, y + 0.39, southV, 0.85, 0.35, 0.55, C.marble);
  return top;
}

const grade = (map: CityMap, p: readonly [number, number]): number => GROUND_Y + map.groundOffset(p[0], p[1]);

function slopedPrism(
  m: CitySolids, a: readonly [number, number], b: readonly [number, number], n: readonly [number, number], w0: number, w1: number,
  yaLo: number, yaHi: number, ybLo: number, ybHi: number, col: Material,
): void {
  const a0: Point2 = [a[0] + n[0] * w0, a[1] + n[1] * w0], a1: Point2 = [a[0] + n[0] * w1, a[1] + n[1] * w1];
  const b0: Point2 = [b[0] + n[0] * w0, b[1] + n[1] * w0], b1: Point2 = [b[0] + n[0] * w1, b[1] + n[1] * w1];
  m.face([[a0[0], yaLo, a0[1]], [b0[0], ybLo, b0[1]], [b0[0], ybHi, b0[1]], [a0[0], yaHi, a0[1]]], col, 0.9);
  m.face([[b1[0], ybLo, b1[1]], [a1[0], yaLo, a1[1]], [a1[0], yaHi, a1[1]], [b1[0], ybHi, b1[1]]], col, 0.84);
  m.face([[a1[0], yaLo, a1[1]], [a0[0], yaLo, a0[1]], [a0[0], yaHi, a0[1]], [a1[0], yaHi, a1[1]]], col, 0.8);
  m.face([[b0[0], ybLo, b0[1]], [b1[0], ybLo, b1[1]], [b1[0], ybHi, b1[1]], [b0[0], ybHi, b0[1]]], col, 0.8);
  m.face([[a0[0], yaHi, a0[1]], [b0[0], ybHi, b0[1]], [b1[0], ybHi, b1[1]], [a1[0], yaHi, a1[1]]], col, 1);
}

function drawPorticoRun(m: CitySolids, map: CityMap, a: Point2, b: Point2, insetDir: Point2, depth: number, h: number, cols: number): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1) return;
  const yaw = Math.atan2(dz, dx), ya = grade(map, a), yb = grade(map, b);
  slopedPrism(m, a, b, insetDir, -0.14, 0.14, ya - 0.45, ya + h, yb - 0.45, yb + h, C.tuff);
  slopedPrism(m, a, b, insetDir, 0, depth, ya + h, ya + h + 0.2, yb + h, yb + h + 0.2, C.terracotta);
  const c0: Point2 = [a[0] + dx * 0.05 + insetDir[0] * (depth - 0.18), a[1] + dz * 0.05 + insetDir[1] * (depth - 0.18)];
  const c1: Point2 = [b[0] - dx * 0.05 + insetDir[0] * (depth - 0.18), b[1] - dz * 0.05 + insetDir[1] * (depth - 0.18)];
  for (let i = 0; i < cols; i++) {
    const t = cols > 1 ? i / (cols - 1) : 0.5;
    const px = c0[0] + (c1[0] - c0[0]) * t, pz = c0[1] + (c1[1] - c0[1]) * t;
    const cy = grade(map, [px, pz]), roofY = ya + (yb - ya) * (0.05 + 0.9 * t) + h;
    ancientColumn(m, px, cy - 0.12, pz, 0.13, Math.max(0.8, roofY - cy + 0.12), "doric", C.limestone, C.marbleShade, yaw);
  }
}

/** Triangular Forum / Acropoli pompeiana (VIII.7.30, P-LOD r8-i7-p30): terrain-seated outdoor sanctuary (no raised slab over walkers). */
export function drawTriangularForum(m: CitySolids, map: CityMap): number {
  // Real P-LOD r8-i7-p30 triangle vertices: north propylon (-33.1, 93.0), east flank to (-1.0, 132.0), west flank to (-35.1, 125.2).
  // The baked Triangular Forum square cover paves the open plaza directly on terrain so outdoor residents walk at grade.
  const portH = 2.05, portD = 1.65;
  drawPorticoRun(m, map, [-30.6, 91.2], [-1.0, 132.0], [-0.8, 0.6], portD, portH, 20);
  drawPorticoRun(m, map, [-35.6, 96.4], [-35.1, 125.2], [1, 0], portD, portH, 12);
  // Single terrain-following cliff overlook parapet along the southern escarpment (no overlapping retaining-plinth seam).
  for (const [p0, p1] of [[[-34.6, 127.0], [-20.0, 132.8]], [[-20.0, 132.8], [-3.2, 136.8]]] as const) {
    const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz);
    const n: Point2 = [-dz / len, dx / len], y0 = grade(map, p0), y1 = grade(map, p1);
    slopedPrism(m, p0, p1, n, -0.17, 0.17, y0 - 0.9, y0 + 0.44, y1 - 0.9, y1 + 0.44, C.tuff);
  }
  // North Ionic Propylon (space 1, six-column entrance portal facing NNW toward Via dei Teatri), seated at local grade.
  const propAt: Point2 = [-33.3, 92.6], propY = grade(map, propAt);
  const propYaw = Math.atan2(90.6 - 94.0, -30.8 - (-36.6));
  const prop = ancientFrame(m, propAt, propY, propYaw);
  prop.box(0, 0, -0.85, 15.5, 4.4, 0.85, C.tuff);
  prop.box(0, 0, 0, 15.5, 4.4, 0.35, C.travertine);
  ancientColumnRow(m, prop.at(-6.2, -1.6), prop.at(6.2, -1.6), 6, propY + 0.35 / M, 4.9 / M, 0.16, "ionic", C.marble, C.marbleShade, propYaw);
  prop.box(0, 0, 5.25, 15.8, 4.6, 0.65, C.marble);
  ridgeRoof(m, [prop.at(-7.9, -2.3), prop.at(7.9, -2.3), prop.at(7.9, 2.3), prop.at(-7.9, 2.3)], propY + 5.9 / M, 0.58, C.terracotta, C.marble, C.terracottaDark);
  // Archaic Doric Temple of Athena / Hercules (space 3), seated at courtyard terrain grade with subterranean podium skirt.
  const templeAt: Point2 = [-17.4, 123.5], templeY = grade(map, templeAt);
  const templeYaw = Math.atan2(-1, -0.78);
  const tf = ancientFrame(m, templeAt, templeY, templeYaw);
  tf.box(11.4, 0, -0.9, 22.8, 13.58, 0.92, look.stone);
  const top = ancientTemple(tf, {
    stair: 3.2, length: 22.8, width: 13.8, podium: 1.45, porch: 4.4, height: 5.2, order: "doric", columns: 6,
  }, look);
  const altarAt = tf.at(-3.8, 0), altarF = ancientFrame(m, altarAt, grade(map, altarAt), templeYaw);
  altarF.box(0, 0, -0.45, 1.35, 1.9, 0.47, C.travertine);
  ancientAltar(altarF, 0, 0, 0, look);
  // Circular Doric tholos / puteal well-house (space 9) at (-9.6, 129.8), seated at local grade.
  const thAt: Point2 = [-9.6, 129.8], [tx, tz] = thAt, thY = grade(map, thAt), tr = 1.45, th = 1.85;
  lathe(m, tx, tz, [[tr, thY - 0.4], [tr, thY + 0.25], [0, thY + 0.25]], 12, C.travertine);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8;
    m.box(tx + Math.cos(a) * tr * 0.82, thY + 0.25, tz + Math.sin(a) * tr * 0.82, 0.18, th, 0.18, C.limestone, a);
  }
  lathe(m, tx, tz, [[tr * 1.06, thY + 0.25 + th], [tr * 0.55, thY + 0.68 + th], [0, thY + 1.08 + th]], 12, C.terracotta);
  // Semicircular marble schola bench (spaces 7/8) at (-14.2, 129.4), seated at local grade.
  const scY = grade(map, [-14.2, 129.4]);
  for (let i = 0; i < 5; i++) {
    const a = -0.7 + i * 0.35;
    m.box(-14.2 + Math.cos(a) * 1.1, scY - 0.3, 129.4 + Math.sin(a) * 1.1, 0.36, 0.72, 0.62, C.marble, a);
  }
  return Math.max(top, propY + 3.8);
}

function bathFixturesFor(b: MapBuilding, scale: number): (frame: PlaceFrame) => FloorFixtures[] {
  const f = landmarkFrame(b.rings[0] ?? []);
  const rooms: BathRoom[] = [
    { kind: "apodyterium", centre: f.at(f.halfU * 0.25, -f.halfV * 0.35), width: 5.5 * scale, length: 9.0 * scale, yaw: f.yaw },
    { kind: "frigidarium", centre: f.at(f.halfU * 0.25, 0), width: 4.8 * scale, length: 4.8 * scale, yaw: f.yaw },
    { kind: "tepidarium", centre: f.at(f.halfU * 0.25, f.halfV * 0.28), width: 4.8 * scale, length: 8.2 * scale, yaw: f.yaw },
    { kind: "caldarium", centre: f.at(f.halfU * 0.42, f.halfV * 0.15), width: 5.2 * scale, length: 11.0 * scale, yaw: f.yaw },
  ];
  return (frame) => {
    const m = citySolids(), labels: FloorFixtures["labels"] = [];
    for (const r of rooms) {
      const [px, , pz] = toPlan(frame, [r.centre[0], 0, r.centre[1]]);
      const centre: Point2 = [px - frame.x, pz - frame.z];
      bathRoom(m, { ...r, centre, yaw: r.yaw - frame.yaw }, 0.08, look);
      labels.push({ name: r.kind[0]!.toUpperCase() + r.kind.slice(1), at: [centre[0], 1.22, centre[1]] });
    }
    return [{ faces: m.faces, labels }];
  };
}

export const pompeiiDistrictLandmarks: Readonly<Record<string, MapLandmark>> = {
  "pompeii/temple-of-venus": {
    draw: drawTempleOfVenus, top: 6.2, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("chapel", "Cella of Venus Pompeiana"), room("reception", "Sanctuary Terrace"), ...romanStaffRooms(own, "Priests' Chamber")]],
        spare: cycle([["chapel", "West Portico"], ["chapel", "East Portico"], ["storage", "Sacristy"]]),
        storeys: 1, eave: 4.6, axis, hall: { width: Math.min(10, width * 0.45), through: b.centre },
        finish: pompeiiCivicFinish, what: "Temple of Venus (VIII.1.3): terraced sanctuary above Porta Marina",
        fixtures: (frame) => templeFixtures(frame, "Venus"),
      };
    },
  },
  "pompeii/central-baths": {
    draw: drawCentralBaths, top: 5.4, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("living", "Palaestra"), room("bath", "Frigidarium"), room("bath", "Tepidarium"), room("bath", "Caldarium"), ...romanStaffRooms(own, "Bath Attendants")]],
        spare: cycle([["bath", "Laconicum"], ["shop-floor", "Via Stabiana Taberna"], ["storage", "Praefurnium"]]),
        storeys: 1, eave: 4.2, axis, hall: { width: Math.min(10, width * 0.4), through: b.centre },
        finish: pompeiiBathsFinish, what: "Central Baths (IX.4.5): Flavian public thermae with palaestra, natatio and vaulted bath wing",
        fixtures: bathFixturesFor(b, 1.0),
      };
    },
  },
  "pompeii/palaestra-baths": {
    draw: drawPalaestraBaths, top: 4.6, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("living", "Exercise Court"), room("bath", "Tepidarium"), room("bath", "Caldarium"), ...romanStaffRooms(own, "Bath Attendants")]],
        spare: cycle([["reception", "Apodyterium"], ["bath", "Frigidarium"], ["storage", "Hypocaust Service"]]),
        storeys: 1, eave: 3.6, axis, hall: { width: Math.min(7, width * 0.42), through: b.centre },
        finish: pompeiiBathsFinish, what: "Balneae et palaestra (VIII.2.23): terraced southern-ridge baths and palaestra",
        fixtures: thermaeFixtures,
      };
    },
  },
  "pompeii/samnite-palaestra": {
    draw: drawSamnitePalaestra, top: 3.8, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("living", "Samnite Palaestra Yard"), room("meeting", "West Exedra"), ...romanStaffRooms(own, "Palaestra Chamber")]],
        spare: cycle([["passage", "North Doric Portico"], ["passage", "South Doric Portico"], ["storage", "Oiling Room"]]),
        storeys: 1, eave: 3.0, axis, hall: { width: Math.min(8, width * 0.5), through: b.centre },
        finish: pompeiiCivicFinish, what: "Area et porticus of Vibius Vinicus (VIII.7.29): Samnite Palaestra with Doric colonnade",
        fixtures: (frame) => arenaFixtures(frame, "Samnite Palaestra"),
      };
    },
  },
  "pompeii/triangular-forum": {
    draw: drawTriangularForum, top: 5.2, noRoofName: true,
    plan(_map, b, own) {
      const { axis, width } = axisOf(b);
      return {
        floors: [[room("chapel", "Doric Temple of Athena"), room("reception", "Ionic Propylon"), ...romanStaffRooms(own, "Priests' Chamber")]],
        spare: cycle([["passage", "East Doric Portico"], ["passage", "West Doric Portico"], ["chapel", "Tholos Well-House"]]),
        storeys: 1, eave: 3.8, axis, hall: { width: Math.min(12, width * 0.42), through: b.centre },
        finish: pompeiiCivicFinish, what: "Triangular Forum / Acropoli pompeiana (VIII.7.30): colonnaded sanctuary around the Doric Temple",
        fixtures: (frame) => templeFixtures(frame, "Athena"),
      };
    },
  },
};
