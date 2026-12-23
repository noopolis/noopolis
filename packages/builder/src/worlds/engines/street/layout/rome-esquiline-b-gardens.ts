// AD 320 landmark exteriors of the Esquiline gardens and their edge (Regiones III, IV and V): the sanctuary of Isis and
// Serapis that names Regio III, the garden palace of the Horti Lamiani with its cistern, the barracks of the second
// cohort of firemen and the domus with the Odyssey landscapes. Pure CitySolids.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientPedimentRoof } from "./ancient-building-kit.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { egyptianObelisk, egyptianSphinx, recliningRiverGod, standingStatue } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, lathe, opening, pilaster, prism, pyramid, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { arcAt, archThrough, blocksOn, m, rectAt, romePaints, stepsDown, type RomePaints } from "./rome-esquiline-b-kit.ts";
import { ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

export const ISEUM_TOP = m(17);
export const HORTI_LAMIANI_TOP = m(14);
export const CASTRA_VIGILUM_II_TOP = m(16.5);
export const DOMUS_GRAZIOSA_TOP = m(11.5);

/** The four-column porch inside the barracks gate, metres from the middle of the plan (Tav. 24). */
const CASTRA_PORCH_V = -18.3;

type Box = readonly [u0: number, u1: number, v0: number, v1: number];
/** A tiled range with rows of openings on every outer wall: `lit` when it is one hall with one light. */
export function range(s: CitySolids, f: LandmarkFrame, y0: number, box: Box, eaveM: number, p: RomePaints, o: { wall?: RomePaints["brick"]; rows?: readonly (readonly [sill: number, wide: number, high: number])[]; pitchM?: number; rise?: number; doorM?: number; lit?: boolean } = {}): void {
  const ring = rectAt(f, ...box), wall = o.wall ?? p.brick;
  prism(s, ring, y0, y0 + m(eaveM), wall, p.roof);
  if (o.rise) ridgeRoof(s, ring, y0 + m(eaveM), m(o.rise), p.roof, wall);
  for (const e of edgesOf(ring)) {
    band(s, e, y0 + m(eaveM - 0.4), m(0.4), 0.12, p.trav);
    const n = Math.floor(e.length / m(o.pitchM ?? 4.4));
    for (const [k, [sill, wide, high]] of (o.rows ?? [[1.6, 1.2, 2]] as const).entries()) for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) * e.length) / n;
      if (k === 0 && o.doorM && Math.abs(at - e.length / 2) < m(o.doorM)) continue;
      opening(s, e, { at, y: y0 + m(sill), width: m(wide), height: m(high), head: "round", glass: illuminated(p.dark, o.lit ?? (i + k) % 4 === 1), frame: p.trav, arcSteps: 4 });
    }
  }
}

/** Iseum of Regio III: a walled court with porticoes on its long sides, a long basin like a Nile down the middle, twin
 *  temples of Isis and Serapis at the north end, sphinxes and two small obelisks. */
export function drawIseumRegioIII(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, dark = "#4d574a";
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.2), p.floor, 0.97);
  // Precinct wall and the porticoes on both long sides and across the north, the channel along the north one.
  for (const v of [-1, 1] as const) {
    block(0, v * (V - 0.4), 0, 2 * U, 0.8, 6.4, p.brick);
    block(0, v * (V - 0.4), 6.4, 2 * U + 0.2, 1.1, 0.3, p.trav);
    ancientColumnRow(s, f.at(m(-U + 4), m(v * (V - 6))), f.at(m(U - 3), m(v * (V - 6))), 16, y0 + m(0.2), m(4.8), m(0.34), "corinthian", p.pink, p.marble, f.yaw);
    block(0.5, v * (V - 6), 5, 2 * U - 6, 0.8, 0.6, p.marble);
    prism(s, rectAt(f, -U + 3.4, U - 0.4, Math.min(v * (V - 0.8), v * (V - 6.5)), Math.max(v * (V - 0.8), v * (V - 6.5))), y0 + m(5.6), y0 + m(5.95), p.roof, p.roof);
  }
  block(U - 0.4, 0, 0, 0.8, 2 * V, 6.4, p.brick); block(U - 0.4, 0, 6.4, 1.1, 2 * V + 0.2, 0.3, p.trav);
  // The pylon gate to the south: two sloping brick towers and a door with a winged sun.
  for (const v of [-1, 1] as const) {
    block(-U + 0.4, v * (V + 9) / 2, 0, 0.8, V - 9, 6.4, p.brick);
    const t = v * 6.2, foot = rectAt(f, -U + 0.1, -U + 3.8, t - 3, t + 3), head = rectAt(f, -U + 0.6, -U + 3.3, t - 2.5, t + 2.5);
    foot.forEach((a, i) => { const c = foot[(i + 1) % 4]!, d = head[(i + 1) % 4]!, e = head[i]!; s.face([[a[0], y0, a[1]], [c[0], y0, c[1]], [d[0], y0 + m(10.4), d[1]], [e[0], y0 + m(10.4), e[1]]], p.stucco, 0.84 + i * 0.04); });
    cap(s, head, y0 + m(10.4), p.trav); block(-U + 1.95, t, 10.4, 3.4, 5.6, 0.6, p.trav);
    for (const h of [2.4, 4.6, 6.8]) block(-U + 0.28, t, h, 0.2, 2.6, 1.3, h === 4.6 ? p.red : p.giallo);
    egyptianObelisk(s, f.at(m(-U + 6), m(v * 5)), y0 + m(0.2), f.yaw, 5.5, p.pink, p.trav, p.gilt);
  }
  stepsDown(s, map, f, y0 + m(0.2), -U, 0, "u-", 6, p.trav);
  block(-U + 1.9, 0, 5.4, 2.6, 6.4, 1.5, p.stucco); block(-U + 0.55, 0, 5.8, 0.2, 3.4, 0.6, p.gilt);
  // The basin with sphinxes along it and the Nile lying at its head.
  block(-4, 0, 0.2, 36, 7, 0.55, p.marble); block(-4, 0, 0.72, 34.8, 5.8, 0.08, p.water);
  for (const u of [-18, -9, 0, 9]) for (const v of [-1, 1] as const) egyptianSphinx(s, f.at(m(u), m(v * 5.6)), y0 + m(0.2), f.yaw + (v > 0 ? -Math.PI / 2 : Math.PI / 2), 2.4, dark, p.marble);
  recliningRiverGod(s, f.at(m(15.6), 0), y0 + m(0.75), f.yaw + Math.PI / 2, 3.2, p.marble, p.water, p.gilt);
  // Twin podium temples side by side at the north end, facing the water.
  for (const v of [-1, 1] as const) {
    const at = v * 9, box = (u0: number, u1: number, w: number) => rectAt(f, u0, u1, at - w, at + w);
    prism(s, box(20, U - 3, 6.2), y0 + m(0.2), y0 + m(2.2), p.marble, p.marble);
    for (const [k, h] of [[0, 1.6], [1, 1.1], [2, 0.6]] as const) block(19.7 - k * 0.45, at, 0.2, 0.5, 8, h, p.trav);
    prism(s, box(24.4, U - 3.6, 5.2), y0 + m(2.2), y0 + m(8.4), v < 0 ? p.stucco : p.red, p.marble);
    ancientColumnRow(s, f.at(m(21), m(at - 5.2)), f.at(m(21), m(at + 5.2)), 4, y0 + m(2.2), m(6.2), m(0.42), "corinthian", p.pink, p.marble, f.yaw);
    block((20 + U - 3) / 2, at, 8.4, U - 23, 12.2, 0.8, p.marble);
    ancientPedimentRoof(s, box(20.2, U - 3.2, 6), y0 + m(9.2), m(2.6), { roof: p.roof, rib: ROME_MARBLE_LOOK.roofRib, gable: p.marble, tympanum: ROME_STONES.tympanumOchre });
    block(24.3, at, 2.2, 0.2, 2.4, 4.4, p.bronze);
    standingStatue(s, { at: f.at(m(17.6), m(at + v * 2.8)), y: y0 + m(0.2), yaw: f.yaw + Math.PI, heightM: 2.6, pose: "draped", attribute: v < 0 ? "patera" : "sceptre", headgear: v < 0 ? "diadem" : "modius", body: p.marble, drapery: dark, accent: p.gilt, pedestalH: 1.1, pedestalStone: p.trav });
  }
  return y0 + ISEUM_TOP;
}

/** Metres along the long axis from the middle of the garden palace to its steps on the pillared walk. */
export const LAMIANI_DOOR_U = -5;

/** Garden palace of the Horti Lamiani: the long two-aisled portico with rounded ends on the east, the basin before it,
 *  the marble hall at the north-west, the round room at the south and flower beds between. */
export function drawHortiLamiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, vc = V - 6, r = 6, e0 = U - r;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.12), p.trav, 0.96);
  // Steps up from the pillared walk between the marble hall and the round room.
  stepsDown(s, map, f, y0 + m(0.12), LAMIANI_DOOR_U, -V, "v-", 7, p.trav);
  // The portico: brick to the garden road, open on slim columns to the water, half cones over its round ends.
  const plan = [...arcAt(f, e0, vc, r, -90, 90, 10), ...arcAt(f, -e0, vc, r, 90, 270, 10)];
  prism(s, plan, y0 + m(5), y0 + m(6), p.stucco, p.roof);
  block(0, vc + r - 0.4, 0, 2 * e0, 0.8, 5, p.brick);
  ridgeRoof(s, rectAt(f, -e0, e0, vc - r - 0.2, vc + r + 0.2), y0 + m(6), m(2.4), p.roof, p.stucco);
  for (const e of [-1, 1] as const) {
    const ring = arcAt(f, e * e0, vc, r - 0.35, e > 0 ? -90 : 90, e > 0 ? 90 : 270, 10);
    for (let i = 0; i < 10; i++) { const [a, c] = [ring[i]!, ring[i + 1]!]; s.box((a[0] + c[0]) / 2, y0, (a[1] + c[1]) / 2, Math.hypot(c[0] - a[0], c[1] - a[1]) * 1.05, m(i % 3 === 1 ? 1.2 : 5), m(0.7), i % 3 === 1 ? p.marble : p.brick, Math.atan2(c[1] - a[1], c[0] - a[0])); }
    pyramid(s, arcAt(f, e * e0, vc, r + 0.2, e > 0 ? -90 : 90, e > 0 ? 90 : 270, 10), y0 + m(6), y0 + m(8.4), p.roof, f.at(m(e * e0), m(vc)));
  }
  ancientColumnRow(s, f.at(m(-e0), m(vc - r + 0.4)), f.at(m(e0), m(vc - r + 0.4)), 28, y0 + m(0.12), m(4.88), m(0.24), "corinthian", p.giallo, p.gilt, f.yaw);
  for (let i = 0; i < 19; i++) block(-e0 + 2 + (i * (2 * e0 - 4)) / 18, vc, 0.12, 0.9, 0.9, 4.88, p.stucco);
  for (const e of edgesOf(rectAt(f, -e0, e0, vc, vc + r))) if (e.n[0] * f.v[0] + e.n[1] * f.v[1] > 0.9) for (let i = 0; i < 20; i++) opening(s, e, { at: ((i + 0.5) * e.length) / 20, y: y0 + m(2.2), width: m(1.8), height: m(2), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 4 });
  // The long basin with its marble edge and bronze jets, Tritons at both ends.
  const bv = vc - r - 4.4;
  block(-3.5, bv, 0.12, 47, 5, 0.6, p.marble); block(-3.5, bv, 0.68, 46, 4, 0.08, p.water);
  for (const u of [-24, -17, -10, -3, 4, 11, 18]) { block(u, bv, 0.7, 0.2, 0.2, 0.5, p.gilt); block(u, bv, 1.2, 0.08, 0.08, 0.8, p.water); }
  for (const e of [-1, 1]) standingStatue(s, { at: f.at(m(e > 0 ? 21.4 : -28.4), m(bv)), y: y0 + m(0.12), yaw: f.yaw + (e > 0 ? Math.PI : 0), heightM: 2.2, pose: "athlete", attribute: "trident", body: p.marble, pedestalH: 1, pedestalStone: p.trav });
  // The marble hall: a gabled front of four columns, and beside it the lower heated rooms.
  range(s, f, y0, [23, 41, -V + 3.3, -V + 16.3], 8.6, p, { wall: p.stucco, lit: true, rows: [[4.6, 1.8, 2.8]], pitchM: 5.6, rise: 2.8 });
  ancientColumnRow(s, f.at(m(24), m(-V + 17.7)), f.at(m(40), m(-V + 17.7)), 6, y0 + m(0.12), m(6), m(0.36), "corinthian", p.pink, p.gilt, f.yaw);
  block(32, -V + 17.4, 6.12, 18.4, 2.2, 0.8, p.marble);
  block(32, -V + 16.35, 0.12, 3, 0.2, 5, p.gilt);
  range(s, f, y0, [6, 23, -V, -V + 9], 5.4, p, { lit: true, rows: [[1.8, 1.3, 2.2]] });
  // The round room and the rooms round it at the south end.
  const [cx, cz] = f.at(m(-36), m(-V + 9));
  lathe(s, cx, cz, [[m(7), y0], [m(7), y0 + m(7.4)], [m(7.4), y0 + m(7.4)], [m(7.4), y0 + m(8)], [m(6.4), y0 + m(8)], [m(5.4), y0 + m(10)], [m(3), y0 + m(11.5)], [0, y0 + m(12)]], 24, p.stucco, f.yaw);
  for (let i = 0; i < 8; i++) { const a = f.yaw + ((i + 0.5) * Math.PI) / 4; s.box(cx + Math.cos(a) * m(7), y0 + m(4), cz + Math.sin(a) * m(7), m(0.24), m(2.4), m(1.4), illuminated(p.dark, true), a); }
  range(s, f, y0, [-U + 0.4, -43.4, -V, -V + 16], 5.2, p, { lit: true, rows: [[1.8, 1.3, 2.2]] });
  range(s, f, y0, [-28.6, -16, -V, -V + 8], 5.2, p, { lit: true, rows: [[1.8, 1.3, 2.2]] });
  // Flower beds with box hedges and statues of the Muses between the buildings and the water.
  for (const u of [-22, -10, 2, 14]) {
    block(u, -V + 12.2, 0.12, 9.4, 4.4, 0.5, p.hedge); block(u, -V + 12.2, 0.3, 8.4, 3.4, 0.5, u % 4 ? "#a8483a" : "#c9a13c");
    standingStatue(s, { at: f.at(m(u), m(-V + 12.2)), y: y0 + m(0.4), yaw: f.yaw + Math.PI / 2, heightM: 1.8, pose: "draped", attribute: u % 4 ? "lyre" : "scroll", body: p.marble, pedestalH: 1, pedestalStone: p.trav });
  }
  return y0 + HORTI_LAMIANI_TOP;
}

/** Castra of the second cohort of the vigiles: a two-storey arcaded brick barracks round a court, the gate to the Via
 *  Labicana through a four-column porch, the fountain in the court, the emperors' shrine at its far end, a watch tower. */
export function drawCastraVigilumII(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, w = 8.4, front = 5, rows = [[1.2, 1.8, 2.6], [6.2, 1.3, 1.9]] as const, gate = -V + front / 2;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.12), p.trav, 0.96);
  range(s, f, y0, [-U, U, V - w, V], 9.6, p, { rows, rise: 1.8 });
  range(s, f, y0, [-U, -U + w, -V, V - w], 9.6, p, { rows, rise: 1.8 });
  range(s, f, y0, [U - w, U, -V, V - w], 9.6, p, { rows, rise: 1.8 });
  for (const e of [-1, 1] as const) range(s, f, y0, e < 0 ? [-U + w, -3, -V, -V + front] : [3, U - w, -V, -V + front], 9.6, p, { rows, rise: 1.4 });
  // The street gate with the cohort's name, open through to the court.
  archThrough(s, f, y0, 0, 2.2, 3.4, 9.6, front, p.brick, p.trav, { ring: 0.5, off: gate });
  for (const e of [-1, 1]) block(e * 2.6, gate, 0, 0.8, front, 9.6, p.trav);
  block(0, gate, 9.6, 6.8, front + 0.4, 0.5, p.trav); block(0, -V - 0.1, 7, 4.8, 0.2, 1.4, p.marble); block(0, -V - 0.22, 7.4, 4, 0.06, 0.5, p.bronze);
  stepsDown(s, map, f, y0 + m(0.12), 0, -V, "v-", 6, p.trav);
  // The arcade round the court: brick piers and a gallery floor.
  const c0 = -V + front, c1 = V - w, cu = U - w;
  for (let i = 0; i < 9; i++) { block(-cu + 2.4 + (i * (2 * cu - 4.8)) / 8, c1 - 2.4, 0.12, 0.8, 0.8, 4.2, p.brick); if (i < 8) for (const u of [-1, 1] as const) block(u * (cu - 2.4), c0 + 1 + (i * (c1 - c0 - 3.4)) / 8, 0.12, 0.8, 0.8, 4.2, p.brick); }
  block(0, c1 - 1.3, 4.3, 2 * cu, 2.9, 0.5, p.trav); for (const u of [-1, 1] as const) block(u * (cu - 1.3), (c0 + c1 - 2.9) / 2, 4.3, 2.9, c1 - c0 - 2.9, 0.5, p.trav);
  // The four-column porch behind the gate, the fountain, the shrine with its gilded emperor.
  for (const u of [-2, 2]) for (const v of [-2, 2]) { const [x, z] = f.at(m(u), m(CASTRA_PORCH_V + v)); ancientColumn(s, x, y0 + m(0.12), z, m(0.28), m(4.2), "corinthian", p.granite, p.marble, f.yaw); }
  block(0, CASTRA_PORCH_V, 4.32, 5, 5, 0.6, p.marble); pyramid(s, rectAt(f, -2.6, 2.6, CASTRA_PORCH_V - 2.6, CASTRA_PORCH_V + 2.6), y0 + m(4.92), y0 + m(6.6), p.roof);
  block(0, -4, 0.12, 7, 4.4, 0.8, p.marble); block(0, -4, 0.86, 6.2, 3.6, 0.1, p.water); block(0, -4, 0.9, 0.9, 0.9, 1.4, p.porphyry); block(0, -4, 2.3, 0.1, 0.1, 0.8, p.water);
  standingStatue(s, { at: f.at(0, m(9)), y: y0 + m(0.12), yaw: f.yaw - Math.PI / 2, heightM: 2.2, pose: "armed", headgear: "diadem", attribute: "sceptre", body: p.gilt, pedestalH: 1.4, pedestalStone: p.trav });
  const tu = -U + 4.2, tv = -V + 4.2;
  block(tu, tv, 9.6, 6, 6, 4.4, p.brick); block(tu, tv, 14, 6.5, 6.5, 0.4, p.trav); pyramid(s, rectAt(f, tu - 3.3, tu + 3.3, tv - 3.3, tv + 3.3), y0 + m(14.4), y0 + m(16.2), p.roof);
  for (const [du, dv] of [[3.03, 0], [-3.03, 0], [0, 3.03], [0, -3.03]] as const) block(tu + du, tv + dv, 11, dv ? 2 : 0.12, dv ? 0.12 : 2, 1.9, illuminated(p.dark, true));
  return y0 + CASTRA_VIGILUM_II_TOP;
}

/** Domus of the Odyssey landscapes on the Cispian slope: an old house of reticulate, its garden portico behind and a
 *  later brick floor over the street rooms. */
export function drawDomusGraziosa(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.tufa);
  cap(s, outer, y0 + m(0.12), p.hedge, 0.95);
  range(s, f, y0, [-U, -U + 9, -V, V], 8.6, p, { wall: p.tufa, rows: [[1.6, 1.1, 1.8], [5.6, 1.1, 1.6]], pitchM: 3.4, rise: 2, doorM: 2.4 });
  range(s, f, y0, [-U + 9, U, -V, -V + 4.4], 5.4, p, { wall: p.tufa, rows: [[2.8, 0.9, 1.2]], pitchM: 3.6, rise: 1.2 });
  range(s, f, y0, [U - 4, U, -V + 4.4, V], 5.4, p, { wall: p.stucco, rows: [[2.8, 0.9, 1.2]], pitchM: 3.6, rise: 1.1 });
  // The garden wall to the south and the portico with the painted frieze above its red pilasters.
  block((-U + 9 + U - 4) / 2, V - 0.25, 0, 2 * U - 13, 0.5, 2.8, p.tufa); block((-U + 9 + U - 4) / 2, V - 0.25, 2.8, 2 * U - 13, 0.8, 0.25, p.roof);
  const u0 = -U + 9.4, u1 = U - 4.4, v = -V + 6.6;
  ancientColumnRow(s, f.at(m(u0), m(v)), f.at(m(u1), m(v)), 5, y0 + m(0.12), m(3.5), m(0.22), "corinthian", p.stucco, p.marble, f.yaw);
  block((u0 + u1) / 2, v, 3.62, u1 - u0 + 0.6, 0.5, 0.45, p.marble);
  prism(s, rectAt(f, u0 - 0.4, u1 + 0.4, -V + 4.4, v + 0.4), y0 + m(4.07), y0 + m(4.3), p.roof, p.roof);
  for (let i = 0; i < 6; i++) block(u0 + 0.4 + (i * (u1 - u0 - 0.8)) / 5, -V + 4.44, 0.12, 0.3, 0.12, 3.6, p.red);
  block((u0 + u1) / 2, -V + 4.44, 2.5, u1 - u0 - 0.6, 0.06, 1.1, "#7fa3ad");
  block((u0 + u1) / 2, 2.6, 0.12, 5, 2, 0.5, p.marble); block((u0 + u1) / 2, 2.6, 0.58, 4.4, 1.4, 0.08, p.water);
  const [front] = edgesOf(rectAt(f, -U, U, -V, V)).filter((e) => e.n[0] * f.u[0] + e.n[1] * f.u[1] < -0.9);
  if (front) { opening(s, front, { at: front.length / 2, y: y0, width: m(1.8), height: m(3), head: "square", glass: p.wood, frame: p.marble }); for (const at of [-1.4, 1.4]) pilaster(s, front, front.length / 2 + m(at), y0, m(3.3), m(0.4), 0.16, p.trav); band(s, front, y0 + m(3.3), m(0.4), 0.24, p.trav, front.length / 2 - m(1.8), front.length / 2 + m(1.8)); }
  stepsDown(s, map, f, y0, -U, 0, "u-", 2.4, p.trav);
  return y0 + DOMUS_GRAZIOSA_TOP;
}
