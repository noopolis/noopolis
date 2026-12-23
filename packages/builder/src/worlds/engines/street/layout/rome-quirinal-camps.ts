// AD 320 camps, gates and porticoes of the Quirinal, the Viminal and the Via Lata (Regiones VI and VII): the Praetorian
// camp eight years after Constantine sent its men away, the city cohorts and their pig market, the first cohort of
// firemen, the portico of Agrippa's world map, the thousand-foot walk, the arch of Gordian and the gates. Pure CitySolids.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { ancientPedimentRoof } from "./ancient-building-kit.ts";
import { drawAncientCityGate } from "./ancient-fortification-kit.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { ancientQuadriga, standingStatue } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, landmarkFrame, opening, prism, pyramid, retainingPlinth, ridgeRoof } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { range } from "./rome-esquiline-b-gardens.ts";
import { archThrough, blocksOn, m, rectAt, romePaints, stepsDown } from "./rome-esquiline-b-kit.ts";
import { COURT_TOP, porticoCourt } from "./rome-quirinal-temples.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

export const PRAETORIA_TOP = m(9.5);
export const CASTRA_URBANA_TOP = m(15);
export const VIGILUM_I_TOP = m(17);
export const VIPSANIA_TOP = m(14);
export const MILIARIENSIS_TOP = m(8.5);
export const GORDIANI_TOP = m(18);
export const OLD_GATE_TOP = m(12);
export const WALL_GATE_TOP = m(15.4);
export const ENCLOSURE_TOP = m(9);

const EACH = [-1, 1] as const;

/** A barrack block of the Praetorian camp: rooms back to back on two floors, a timber gallery down both long sides. The
 *  stores are one hall deep, with loading doors and sacks at the wall. */
export function drawCenturiae(s: CitySolids, map: CityMap, b: MapBuilding, kind: "barracks" | "stores"): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, stores = kind === "stores", walk = stores ? 1.6 : 2.4, v1 = V - walk;
  retainingPlinth(s, map, outer, y0, p.tufa);
  cap(s, outer, y0 + m(0.12), p.rough, 0.95);
  const ring = rectAt(f, -U, U, -v1, v1), eave = 6.4, n = Math.round((2 * U) / 4.6), step = (2 * U) / n;
  prism(s, ring, y0, y0 + m(eave), p.brick, p.roof);
  ridgeRoof(s, ring, y0 + m(eave), m(2.2), p.roof, p.brick);
  for (const e of edgesOf(ring)) {
    band(s, e, y0 + m(eave - 0.4), m(0.4), 0.12, p.trav);
    if (Math.abs(e.n[0] * f.v[0] + e.n[1] * f.v[1]) < 0.9) { opening(s, e, { at: e.length / 2, y: y0 + m(1.4), width: m(1.2), height: m(1.8), head: "round", glass: p.dark, frame: p.trav, arcSteps: 3 }); continue; }
    for (let i = 0; i < n; i++) {
      const at = m((i + 0.5) * step), wide = stores && i % 3 === 1;
      opening(s, e, { at, y: y0 + m(0.12), width: m(wide ? 2.6 : 1.2), height: m(wide ? 3 : 2.3), head: "square", glass: wide || i % 4 ? p.wood : p.dark, frame: p.trav });
      opening(s, e, { at, y: y0 + m(4), width: m(stores ? 0.8 : 1.1), height: m(1.3), head: stores ? "square" : "round", glass: p.dark, frame: p.trav, arcSteps: 3 });
    }
  }
  for (const v of EACH) {
    stepsDown(s, map, f, y0 + m(0.12), 0, v * V, v > 0 ? "v+" : "v-", 2 * U, p.tufa);
    if (stores) { for (let i = 1; i < n; i += 3) { block(-U + (i + 0.5) * step + 2.2, v * (v1 + 0.7), 0.12, 1.5, 0.9, 0.9, "#cdb877"); block(-U + (i + 0.5) * step, v * (V - 0.9), 3.4, 3.4, 1.6, 0.16, p.wood); } continue; }
    // Posts, a gallery floor and its rail, and the tiled lean-to over them.
    for (let i = 0; i <= n; i += 2) block(-U + 0.3 + (i * (2 * U - 0.6)) / n, v * (V - 0.3), 0.12, 0.26, 0.26, 5.5, p.wood);
    block(0, v * (V - walk / 2), 3.1, 2 * U, walk, 0.2, p.wood); block(0, v * (V - 0.2), 4.1, 2 * U, 0.1, 0.12, p.wood);
    block(0, v * (V - walk / 2), 5.62, 2 * U + 0.4, walk + 0.5, 0.2, p.roof);
    for (let i = 3; i < n; i += 9) for (let k = 0; k < 7; k++) block(-U + i * step + k * 0.42, v * (V + 0.6), 0, 0.42, 1, 0.45 * (k + 1), p.wood);
  }
  return y0 + PRAETORIA_TOP;
}

/** A barracks of ranges on two floors round its yard, with an arcade, a gate tower and the shrine of the emperor. The
 *  gate looks along `front`; `yard` paves the court when the plan has none cut out. */
function barracks(s: CitySolids, map: CityMap, b: MapBuilding, o: { deep: number; front: "u+" | "u-" | "v+" | "v-"; yard: boolean; eaveM: number }): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, d = o.deep, rows = [[1.2, 1.8, 2.6], [6, 1.3, 1.9]] as const, look = { rows, rise: 1.8 };
  const alongU = o.front[0] === "v", sign = o.front[1] === "+" ? 1 : -1, gate = 3;
  retainingPlinth(s, map, outer, y0, p.brick);
  if (o.yard) cap(s, outer, y0 + m(0.12), p.trav, 0.96);
  for (const e of EACH) {
    const front = e === sign;
    const lo = (a: number): readonly [number, number] => (e > 0 ? [a - d, a] : [-a, -a + d]);
    if (alongU) {
      const [v0, v1] = lo(V), [u0, u1] = lo(U);
      if (front) for (const k of EACH) range(s, f, y0, k < 0 ? [-U, -gate, v0, v1] : [gate, U, v0, v1], o.eaveM, p, look);
      else range(s, f, y0, [-U, U, v0, v1], o.eaveM, p, look);
      range(s, f, y0, [u0, u1, -V + d, V - d], o.eaveM, p, look);
    } else {
      const [u0, u1] = lo(U), [v0, v1] = lo(V);
      if (front) for (const k of EACH) range(s, f, y0, k < 0 ? [u0, u1, -V, -gate] : [u0, u1, gate, V], o.eaveM, p, look);
      else range(s, f, y0, [u0, u1, -V, V], o.eaveM, p, look);
      range(s, f, y0, [-U + d, U - d, v0, v1], o.eaveM, p, look);
    }
  }
  // The gate: an arch through the front range under a tower with the cohort's name in bronze.
  const half = alongU ? V : U, off = sign * (half - d / 2), top = o.eaveM + 2.6;
  const put = (along: number, across: number, h: number, long: number, wide: number, high: number, c: typeof p.brick): void => (alongU ? block(along, across, h, long, wide, high, c) : block(across, along, h, wide, long, high, c));
  archThrough(s, f, y0, 0, 2.2, 3.6, top, d, p.brick, p.trav, { ring: 0.5, off, crossV: !alongU });
  for (const e of EACH) put(e * 2.6, off, 0, 0.8, d, top, p.trav);
  put(0, off, top, 7, d + 0.5, 0.5, p.trav); put(0, off, top + 0.5, 6, d - 1, 1, p.brick);
  put(0, sign * (half + 0.1), 7, 4.8, 0.2, 1.4, p.marble); put(0, sign * (half + 0.22), 7.4, 4, 0.06, 0.5, p.bronze);
  stepsDown(s, map, f, y0 + m(0.12), alongU ? 0 : sign * half, alongU ? sign * half : 0, o.front, 6, p.trav);
  // The arcade of brick piers under a gallery on the two long sides of the yard.
  const cu = U - d, cv = V - d, n = Math.round((2 * cu) / 4.6);
  for (const v of EACH) { for (let i = 0; i <= n; i++) block(-cu + 0.5 + (i * (2 * cu - 1)) / n, v * (cv - 2.4), 0.12, 0.8, 0.8, 4.2, p.brick); block(0, v * (cv - 1.3), 4.3, 2 * cu, 2.9, 0.5, p.trav); }
  // Opposite the gate: the shrine with a gilded emperor between two standards.
  const back = -sign * ((alongU ? cv : cu) - 6);
  put(0, back, 0.12, 6, 4.4, 0.9, p.marble);
  const [x, z] = alongU ? [0, back] : [back, 0], facing = alongU ? (sign * Math.PI) / 2 : sign > 0 ? 0 : Math.PI;
  standingStatue(s, { at: f.at(m(x), m(z)), y: y0 + m(1.02), yaw: f.yaw + facing, heightM: 2.4, pose: "armed", attribute: "sceptre", headgear: "diadem", body: p.gilt, pedestalH: 0.8, pedestalStone: p.trav });
  for (const e of EACH) { put(e * 2.3, back, 1.02, 0.12, 0.12, 3.6, p.wood); put(e * 2.3, back, 4.1, 0.7, 0.14, 0.7, p.red); put(e * 2.3, back, 4.9, 0.4, 0.3, 0.4, p.gilt); }
  return y0;
}

/** Castra Urbana of Aurelian, for the city cohorts beside the pig market. */
export const drawCastraUrbana = (s: CitySolids, map: CityMap, b: MapBuilding): number => barracks(s, map, b, { deep: 9, front: "u+", yard: false, eaveM: 9 }) + CASTRA_URBANA_TOP;

/** Statio of the first cohort of firemen by the Via Lata: the largest of the seven, with a pool for the pumps. */
export function drawCastraVigilumI(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = eastFrame(b.rings[0] ?? []), y0 = barracks(s, map, b, { deep: 10, front: f.v[0] < 0 ? "v+" : "v-", yard: true, eaveM: 10 }), p = romePaints(), block = blocksOn(s, f, y0);
  for (const u of [-26, 26]) { block(u, 0, 0.12, 14, 7, 0.8, p.marble); block(u, 0, 0.86, 13.2, 6.2, 0.1, p.water); }
  // Two pump carts with their brass cylinders and a rack of hooked poles beside the pools.
  for (const u of [-14, 14]) { block(u, 6, 0.5, 3, 1.4, 0.5, p.wood); for (const k of [-0.5, 0.5]) block(u + k, 6, 1, 0.5, 0.5, 0.8, p.gilt); block(u, 6, 1.9, 3.4, 0.12, 0.12, p.wood); for (const k of EACH) for (const w of EACH) block(u + k * 1.1, 6 + w * 0.8, 0.12, 0.8, 0.12, 0.8, p.wood); }
  const tu = -f.halfU * CITY_UNIT + 5, tv = -f.halfV * CITY_UNIT + 5;
  block(tu, tv, 10, 6.4, 6.4, 4, p.brick); block(tu, tv, 14, 7, 7, 0.4, p.trav); pyramid(s, rectAt(f, tu - 3.4, tu + 3.4, tv - 3.4, tv + 3.4), y0 + m(14.4), y0 + m(16.6), p.roof);
  return y0 + VIGILUM_I_TOP;
}

/** Forum Suarium, the pig market by the camp of the city cohorts: shops behind a plain portico round the pens. */
export function drawForumSuarium(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const p = romePaints(), { f, y0, block, cu, cv } = porticoCourt(s, map, b, p, { deep: 7.5, colM: 4, gapM: 3.8, order: "tuscan", shaft: p.trav, wall: p.tufa, gates: ["u+", "u-"], gateM: 5 });
  for (const u of [-cu * 0.62, -cu * 0.2, cu * 0.2, cu * 0.62]) for (const v of EACH) {
    const w = cu * 0.34, d = cv * 0.6, at = v * cv * 0.48;
    for (const e of EACH) { block(u, at + (e * d) / 2, 0.5, w, 0.1, 0.12, p.wood); block(u, at + (e * d) / 2, 1, w, 0.1, 0.12, p.wood); block(u + (e * w) / 2, at, 0.5, 0.1, d, 0.12, p.wood); block(u + (e * w) / 2, at, 1, 0.1, d, 0.12, p.wood); for (const k of EACH) block(u + (e * w) / 2, at + (k * d) / 2, 0, 0.18, 0.18, 1.3, p.wood); }
    // Pigs at the trough.
    block(u, at + v * d * 0.36, 0, w * 0.6, 0.6, 0.4, p.rough);
    for (const [du, dv] of [[-0.24, 0.1], [0.05, -0.12], [0.28, 0.06]] as const) { block(u + du * w, at + dv * d, 0.28, 1.1, 0.44, 0.46, "#c99a86"); block(u + du * w + 0.66, at + dv * d, 0.4, 0.34, 0.3, 0.3, "#b98672"); for (const k of EACH) block(u + du * w + k * 0.36, at + dv * d, 0, 0.12, 0.36, 0.3, "#b98672"); }
  }
  standingStatue(s, { at: f.at(0, 0), y: y0, yaw: f.yaw, heightM: 2.2, pose: "athlete", attribute: "none", body: p.bronze, pedestalH: 1.3, pedestalStone: p.trav });
  return y0 + COURT_TOP;
}

/** Porticus Vipsania along the Via Lata (7 BC): a double portico open to the street, a planted walk and the back wall
 *  that carried the map of the world. */
export function drawPorticusVipsania(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, street = f.v[0] < 0 ? 1 : -1, n = 37;
  retainingPlinth(s, map, outer, y0, p.trav);
  cap(s, outer, y0 + m(0.12), p.trav, 0.97);
  const row = (v: number, order: "corinthian" | "tuscan", r: number, high: number): void => ancientColumnRow(s, f.at(m(-U + 1.2), m(v)), f.at(m(U - 1.2), m(v)), n, y0 + m(0.12), m(high), m(r), order, order === "tuscan" ? p.trav : p.marble, p.marble, f.yaw);
  row(street * (V - 1.2), "corinthian", 0.44, 7); row(street * (V - 15), "corinthian", 0.44, 7);
  for (let i = 0; i < 18; i++) block(-U + 5 + (i * (2 * U - 10)) / 17, street * (V - 8), 0.12, 0.9, 0.9, 7, p.trav);
  for (const v of [V - 1.2, V - 15]) block(0, street * v, 7.12, 2 * U - 1, 1.1, 1.1, p.marble);
  ridgeRoof(s, rectAt(f, -U + 0.4, U - 0.4, Math.min(street * (V - 0.4), street * (V - 15.8)), Math.max(street * (V - 0.4), street * (V - 15.8))), y0 + m(8.22), m(3.2), p.roof, p.marble);
  // The planted walk with a channel of the Aqua Virgo down its middle.
  block(0, street * (V - 22), 0.12, 2 * U - 6, 9, 0.1, "#6f8f57"); block(0, street * (V - 22), 0.2, 2 * U - 12, 1.5, 0.35, p.marble); block(0, street * (V - 22), 0.5, 2 * U - 13, 0.9, 0.1, p.water);
  for (const k of EACH) block(0, street * (V - 22 + k * 3.6), 0.2, 2 * U - 8, 0.9, 0.8, p.hedge);
  // The back portico: the long wall of the world map behind a low row of columns.
  row(-street * (V - 9), "tuscan", 0.34, 4.6); block(0, -street * (V - 9), 4.72, 2 * U - 1, 0.9, 0.7, p.trav);
  block(0, -street * (V - 0.5), 0, 2 * U, 1, 8.4, p.brick); block(0, -street * (V - 0.5), 8.4, 2 * U + 0.2, 1.4, 0.35, p.trav);
  const roofV = (v: number, h: number, u: number): [number, number, number] => { const [x, z] = f.at(m(u), m(v)); return [x, y0 + m(h), z]; };
  s.face([roofV(-street * (V - 1), 7.4, -U + 0.3), roofV(-street * (V - 1), 7.4, U - 0.3), roofV(-street * (V - 9.6), 5.42, U - 0.3), roofV(-street * (V - 9.6), 5.42, -U + 0.3)], p.roof, 0.94);
  for (let i = 0; i < 17; i++) block(-U + 10 + (i * (2 * U - 20)) / 16, -street * (V - 1.08), 1.2, (2 * U - 20) / 17, 0.12, 3.2, i % 3 === 0 ? "#7fa3ad" : i % 3 === 1 ? "#a9b384" : p.giallo);
  for (const e of EACH) { block(e * (U - 0.4), 0, 0.12, 0.8, 2 * V - 34, 5, p.brick); standingStatue(s, { at: f.at(m(e * (U - 6)), m(street * (V - 22))), y: y0 + m(0.2), yaw: f.yaw + (e > 0 ? Math.PI : 0), heightM: 2.3, pose: e > 0 ? "armed" : "draped", attribute: e > 0 ? "trident" : "globe", body: p.marble, pedestalH: 1.2, pedestalStone: p.trav }); }
  stepsDown(s, map, f, y0 + m(0.12), 0, street * V, street > 0 ? "v+" : "v-", 2 * U - 2, p.trav);
  return y0 + VIPSANIA_TOP;
}

/** Porticus Miliariensis in the gardens of Sallust: a covered walk of a thousand paces there and back, open both sides. */
export function drawPorticusMiliariensis(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.12), p.floor, 0.97);
  for (const v of EACH) {
    ancientColumnRow(s, f.at(m(-U + 1), m(v * (V - 0.9))), f.at(m(U - 1), m(v * (V - 0.9))), 47, y0 + m(0.12), m(4.6), m(0.29), "corinthian", p.giallo, p.marble, f.yaw);
    block(0, v * (V - 0.9), 4.72, 2 * U - 1, 0.7, 0.7, p.marble);
  }
  for (let i = 0; i < 12; i++) { const u = -U + 9 + (i * (2 * U - 18)) / 11; block(u, 0, 0.12, 5, 0.6, 4.6, p.stucco); for (const v of EACH) block(u, v * 0.33, 1.2, 4, 0.06, 2.2, i % 2 ? p.red : p.giallo); }
  ridgeRoof(s, rectAt(f, -U + 0.4, U - 0.4, -V + 0.3, V - 0.3), y0 + m(5.42), m(2), p.roof, p.stucco);
  for (const e of EACH) stepsDown(s, map, f, y0 + m(0.12), e * U, 0, e > 0 ? "u+" : "u-", 2 * V - 2, p.trav);
  return y0 + MILIARIENSIS_TOP;
}

/** The arch of the young Gordian on the parade ground (AD 241 to 243): three bays, columns and a four-horse chariot. */
export function drawArcusGordiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, mid = 3.1, side = 1.7, at = 8.1;
  for (const e of EACH) {
    block((e * (mid + at - side)) / 2, 0, -1.2, at - side - mid, 2 * V - 1.6, 13, p.marble);
    block((e * (at + side + U)) / 2, 0, -1.2, U - at - side, 2 * V - 1.6, 13, p.marble);
    archThrough(s, f, y0, e * at, side, 3.6, 11.8, 2 * V - 1.6, p.marble, p.trav, { ring: 0.45 });
    for (const v of EACH) block(e * at, v * (V - 0.75), 6.4, 4.2, 0.14, 2.4, p.rough);
  }
  archThrough(s, f, y0, 0, mid, 6, 11.8, 2 * V - 1.6, p.marble, p.trav, { ring: 0.6 });
  block(0, 0, 11.8, 2 * U + 0.4, 2 * V - 0.4, 0.9, p.trav); block(0, 0, 12.7, 2 * U - 0.6, 2 * V - 1.8, 2.6, p.marble); block(0, 0, 15.3, 2 * U, 2 * V - 1.2, 0.4, p.trav);
  for (const v of EACH) {
    for (const h of [13.2, 13.9]) block(0, v * (V - 0.86), h, 12, 0.08, 0.4, p.bronze);
    for (const u of [-U + 1, -4.8, 4.8, U - 1]) { const [x, z] = f.at(m(u), m(v * (V - 0.1))); block(u, v * (V - 0.1), 0, 1.4, 1.2, 1.8, p.trav); ancientColumn(s, x, y0 + m(1.8), z, m(0.44), m(9), "corinthian", p.pink, p.marble, f.yaw); block(u, v * (V - 0.1), 10.8, 1.2, 1.2, 1, p.marble); }
  }
  ancientQuadriga(s, f.at(0, 0), y0 + m(15.7), f.yaw + Math.PI / 2, 1, p.gilt);
  return y0 + GORDIANI_TOP;
}

/** A gate of the old Republican wall, long since swallowed by the city: tufa piers, one arch, no doors any more. */
export function drawOldGate(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, bay = 2.8;
  for (const e of EACH) {
    block((e * (bay + U)) / 2, 0, -1.4, U - bay, 2 * V, 10.4, p.tufa);
    for (let k = 0; k < 5; k++) block((e * (bay + U)) / 2, 0, 0.6 + k * 1.7, U - bay + 0.08, 2 * V + 0.08, 0.1, p.rough);
    for (const v of EACH) block(e * (bay + 0.5), v * (V + 0.06), 0, 0.9, 0.2, 4.6, p.trav);
  }
  archThrough(s, f, y0, 0, bay, 4.6, 9, 2 * V, p.tufa, p.trav, { ring: 0.7 });
  block(0, 0, 9, 2 * U + 0.4, 2 * V + 0.4, 0.5, p.trav); block(0, 0, 9.5, 2 * U - 1, 2 * V - 1, 0.8, p.tufa);
  for (let i = 0; i < 7; i++) for (const v of EACH) block(-U + 1 + (i * (2 * U - 2)) / 6, v * (V - 0.7), 10.3, 1, 0.5, 0.9, p.tufa);
  ancientPedimentRoof(s, rectAt(f, -bay - 0.6, bay + 0.6, V - 0.1, V + 0.5), y0 + m(8.9), m(1), { roof: p.trav, rib: ROME_MARBLE_LOOK.trim, gable: p.trav, tympanum: ROME_STONES.tympanumOchre });
  return y0 + OLD_GATE_TOP;
}

/** A gate of the Aurelian wall as it stood before Honorius: one travertine arch between two half-round brick towers. */
export function drawWallGate(s: CitySolids, map: CityMap, b: MapBuilding, arches: 1 | 2): number {
  const f = landmarkFrame(b.rings[0] ?? []);
  // Outside is away from the middle of the map, which lies south-west of every gate here.
  return drawAncientCityGate(s, map, b, ROME_BRICK_LOOK, { arches, heightM: 11, towerRadiusM: 3.8, outwardSign: f.v[0] - f.v[1] >= 0 ? 1 : -1, clampGallery: true });
}

/** A long low piece on sloping ground, cut in bays of about `bay` m that each stand on their own ground. */
function bays(map: CityMap, b: MapBuilding, bay: number, each: (at: readonly [number, number], ground: number, length: number, i: number) => void): number {
  const f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b), n = Math.max(1, Math.round((2 * f.halfU * CITY_UNIT) / bay)), step = (2 * f.halfU) / n;
  let top = y0;
  for (let i = 0; i < n; i++) { const at = f.at((i + 0.5) * step - f.halfU, 0), ground = map.hasTerrain ? GROUND_Y + map.groundOffset(at[0], at[1]) : y0; each(at, ground, step, i); top = Math.max(top, ground); }
  return top + ENCLOSURE_TOP;
}

/** The outer wall of the gardens round the Baths of Diocletian: brick with pilasters and a tiled coping. */
export function drawPeribolus(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = landmarkFrame(b.rings[0] ?? []), p = romePaints(), thick = 2 * f.halfV;
  return bays(map, b, 7.5, ([x, z], g, length) => {
    s.box(x, g - m(1.5), z, length, m(8.7), thick - m(0.9), p.brick, f.yaw);
    s.box(x, g - m(1.5), z, m(1.3), m(8.5), thick, p.brick, f.yaw);
    s.box(x, g + m(3.4), z, length, m(0.35), thick - m(0.6), p.trav, f.yaw);
    s.box(x, g + m(7.2), z, length, m(0.4), thick, p.trav, f.yaw);
    s.box(x, g + m(7.6), z, length, m(0.4), thick - m(0.6), p.roof, f.yaw);
  });
}

/** The vaulted rooms that lean on the inside of the camp wall: one door and one window a room, the wall walk on top. */
export function drawCellaeCastrorum(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = landmarkFrame(b.rings[0] ?? []), p = romePaints(), v = f.halfV;
  return bays(map, b, 4.4, ([x, z], g, length, i) => {
    s.box(x, g - m(1), z, length, m(5.5), 2 * v, p.brick, f.yaw);
    s.box(x, g + m(4.5), z, length, m(0.3), 2 * v + m(0.3), p.trav, f.yaw);
    for (const side of EACH) {
      const ring = rectAt({ ...f, at: (u, w) => [x + f.u[0] * u + f.v[0] * w, z + f.u[1] * u + f.v[1] * w] }, -length * CITY_UNIT / 2, length * CITY_UNIT / 2, -v * CITY_UNIT, v * CITY_UNIT);
      const e = edgesOf(ring).find((edge) => (edge.n[0] * f.v[0] + edge.n[1] * f.v[1]) * side > 0.9);
      if (!e) continue;
      opening(s, e, { at: e.length / 2, y: g + m(0.05), width: m(1.2), height: m(2.2), head: "round", glass: i % 3 ? p.wood : p.dark, frame: p.trav, arcSteps: 3 });
      opening(s, e, { at: e.length / 2, y: g + m(3), width: m(0.7), height: m(0.8), head: "square", glass: p.dark, frame: p.trav });
    }
  });
}
