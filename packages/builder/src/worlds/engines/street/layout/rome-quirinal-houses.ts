// AD 320 gardens and great houses of the Quirinal and the Pincian (Regiones VI and VII): the round summer hall, obelisk
// and walks of the gardens of Sallust, the hillside terrace of Lucullus, the octagon of the Acilii and six excavated
// town houses, each with its own street front, court and hall. Pure CitySolids.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { egyptianObelisk, standingStatue, type StatuePose } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, lathe, opening, pilaster, polygon, prism, pyramid, retainingPlinth } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { range } from "./rome-esquiline-b-gardens.ts";
import { arcAt, blocksOn, m, rectAt, romePaints, stepsDown } from "./rome-esquiline-b-kit.ts";

export const SALLUSTIANI_TOP = m(18);
export const OBELISCUS_SALLUSTIANUS_TOP = m(21);
export const LUCULLANI_TOP = m(13);
export const OCTAGON_PINCIUS_TOP = m(16);
export const QUIRINAL_DOMUS_TOP = m(13);

const EACH = [-1, 1] as const;

/** The summer hall of the gardens of Sallust: a round hall under a dome with ribs, a deep fountain hall behind it and a
 *  tall row of rooms with timber galleries, half in the hill, its porch open to the long pool of the valley. */
export function drawHortiSallustiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, r = 11.2;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.12), p.trav, 0.96);
  const [cx, cz] = f.at(m(-2), 0), at = (h: number): number => y0 + m(h);
  lathe(s, cx, cz, [[m(r), y0], [m(r), at(9.4)], [m(r + 0.3), at(9.4)], [m(r + 0.3), at(10)], [m(r - 0.8), at(10)], [m(r * 0.8), at(12.6)], [m(r * 0.5), at(14.6)], [m(r * 0.2), at(15.4)], [0, at(15.5)]], 24, p.brick, f.yaw);
  for (let i = 0; i < 8; i++) { const a = f.yaw + ((i + 0.5) * Math.PI) / 4; for (const [k, h, w] of [[0.94, 9.9, 1.4], [0.78, 12.2, 1.3], [0.52, 14.1, 1.1]] as const) s.box(cx + Math.cos(a) * m(r * k), at(h), cz + Math.sin(a) * m(r * k), m(w), m(0.8), m(1.1), p.stucco, a); }
  edgesOf(polygon(cx, cz, m(r), 24, f.yaw)).forEach((e, i) => { if (i % 3 === 0) opening(s, e, { at: e.length / 2, y: at(5.6), width: m(1.8), height: m(2.8), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 5 }); });
  // The west side: the fountain hall with its half dome; the east side: the porch of the emperor to the garden pool.
  range(s, f, y0, [-U, -r - 1, -7, 7], 9, p, { rows: [[5.4, 1.6, 2.2]], pitchM: 5, rise: 2.2, lit: true });
  range(s, f, y0, [r - 3, U - 6, -8, 8], 8.6, p, { wall: p.stucco, rows: [[4.6, 1.6, 2.4]], pitchM: 5, rise: 2.2, lit: true });
  ancientColumnRow(s, f.at(m(U - 1.2), m(-V + 5)), f.at(m(U - 1.2), m(V - 5)), 9, at(0.12), m(5.4), m(0.34), "corinthian", p.giallo, p.marble, f.yaw);
  block(U - 1.2, 0, 5.52, 0.9, 2 * V - 9, 0.7, p.marble); block(U - 3.4, 0, 6.22, 5.6, 2 * V - 8.6, 0.3, p.roof);
  // The tall wing on the hill side: four floors of rooms with galleries on brackets.
  range(s, f, y0, [-U + 2, U - 8, -V, -r - 0.6], 13, p, { rows: [[1.4, 1.4, 2.2], [5, 1.4, 2.2], [8.8, 1.4, 2.2]], pitchM: 4.4, rise: 1.8 });
  for (const h of [4.3, 8.1]) { block(-3, -r + 0.1, h, 2 * U - 12, 1.4, 0.18, p.wood); block(-3, -r + 0.76, h + 0.18, 2 * U - 12, 0.08, 0.9, p.wood); }
  range(s, f, y0, [-U + 8, U - 14, r + 0.6, V], 6.4, p, { rows: [[1.8, 1.4, 2.4]], pitchM: 4.6, rise: 1.6, lit: true });
  for (const [v, pose, attribute] of [[-6, "athlete", "none"], [6, "draped", "lyre"]] as const) standingStatue(s, { at: f.at(m(U - 3.4), m(v)), y: at(0.12), yaw: f.yaw, heightM: 2.1, pose, attribute, body: p.marble, pedestalH: 1.1, pedestalStone: p.trav });
  stepsDown(s, map, f, at(0.12), U, 0, "u+", 2 * V - 10, p.trav);
  return y0 + SALLUSTIANI_TOP;
}

/** The obelisk of the gardens of Sallust, a Roman copy of the one in the great circus (it stands over the Spanish Steps). */
export function drawObeliscusSallustianus(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const f = eastFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT;
  block(0, 0, -0.8, 2 * U, 2 * U, 1.1, p.trav);
  return egyptianObelisk(s, f.at(0, 0), y0 + m(0.3), f.yaw, 13.9, p.pink, p.trav, p.gilt);
}

/** The terrace of the gardens of Lucullus: a curve of columns like a theatre on the brow of the hill, its back wall in
 *  niches, a round summer house on the axis and stairs to the lower walk. */
export function drawHortiLucullani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  retainingPlinth(s, map, outer, y0, p.tufa);
  prism(s, outer, y0, y0 + m(0.5), p.tufa, p.trav);
  const c = centreOfCurve(outer, f), at = (r: number, deg: number): [number, number] => { const a = (deg * Math.PI) / 180, [x, z] = f.at(m(c.u + r * Math.cos(a)), m(c.v + c.sign * r * Math.sin(a))); return [x, z]; };
  const n = 34;
  for (let i = 0; i <= n; i++) {
    const deg = 1.6 + (i * 176.8) / n, [x, z] = at(c.r0 + 0.8, deg), a = f.yaw + (c.sign * deg * Math.PI) / 180;
    ancientColumn(s, x, y0 + m(0.5), z, m(0.36), m(5.6), "corinthian", p.marble, p.trav, a);
    if (i === n) break;
    // Back wall, beam and roof, bay by bay round the curve.
    const mid = deg + 88.4 / n, turn = f.yaw + (c.sign * mid * Math.PI) / 180, long = (Math.PI * c.r1) / n, [wx, wz] = at(c.r1 - 0.5, mid), [bx, bz] = at(c.r0 + 0.8, mid);
    s.box(wx, y0 + m(0.5), wz, m(0.8), m(7.4), m(long * 1.03), p.stucco, turn);
    s.box(bx, y0 + m(6.1), bz, m(0.8), m(0.7), m(long * 0.9), p.marble, turn);
    const [nx, nz] = at(c.r1 - 0.96, mid); s.box(nx, y0 + m(1.6), nz, m(0.1), m(3.4), m(long * 0.5), i % 2 ? p.red : p.dark, turn);
    const e0 = deg, e1 = deg + 176.8 / n, q = (r: number, d: number, h: number): [number, number, number] => { const [px, pz] = at(r, d); return [px, y0 + m(h), pz]; };
    s.face([q(c.r1, e0, 8.1), q(c.r1, e1, 8.1), q(c.r0 + 0.2, e1, 6.8), q(c.r0 + 0.2, e0, 6.8)], p.roof, 0.95);
    if (i % 4 === 2) { const [sx, sz] = at(c.r1 - 2.4, mid); standingStatue(s, { at: [sx, sz], y: y0 + m(0.5), yaw: turn + Math.PI, heightM: 2, pose: (["draped", "athlete", "orator"] as const)[i % 3]!, body: p.marble, pedestalH: 1, pedestalStone: p.trav }); }
  }
  // The two ends of the curve are closed by small gabled rooms.
  for (const e of EACH) { const mid = (c.r0 + c.r1) / 2; block(c.u + e * mid, c.v + c.sign * 1, 0.5, c.r1 - c.r0, 3.4, 7.6, p.stucco); block(c.u + e * mid, c.v + c.sign * 1, 8.1, c.r1 - c.r0 + 0.5, 3.9, 0.4, p.trav); }
  return y0 + LUCULLANI_TOP;
}
/** Where a half-ring footprint is centred, in metres of its frame, and to which side of its long axis it bends. */
function centreOfCurve(outer: readonly (readonly [number, number])[], f: ReturnType<typeof eastFrame>): { u: number; v: number; sign: 1 | -1; r0: number; r1: number } {
  const local = outer.map(([x, z]) => [((x - f.cx) * f.u[0] + (z - f.cz) * f.u[1]) * CITY_UNIT, ((x - f.cx) * f.v[0] + (z - f.cz) * f.v[1]) * CITY_UNIT] as const);
  const V = f.halfV * CITY_UNIT, r1 = f.halfU * CITY_UNIT, low = local.filter(([, v]) => v < -V + 1).length, high = local.filter(([, v]) => v > V - 1).length;
  // The open ends of the curve are its widest points: they lie on the side of the centre.
  const ends = local.filter(([u]) => Math.abs(u) > r1 - 1), side = ends.reduce((sum, [, v]) => sum + v, 0) / Math.max(1, ends.length), sign = (Math.abs(side) > 1 ? side > 0 : high < low) ? -1 : 1;
  const v = -sign * V, r0 = Math.min(...local.map(([u, w]) => Math.hypot(u, w - v)));
  return { u: 0, v, sign, r0, r1 };
}

/** The octagon in the gardens of the Acilii on the Pincian: a brick summer house with niches under a low tiled cone. */
export function drawOctagonPincius(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), r = Math.min(f.halfU, f.halfV) * CITY_UNIT - 2.4, ring = polygon(f.cx, f.cz, m(r), 8, f.yaw + Math.PI / 8);
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.15), p.floor, 0.96);
  prism(s, ring, y0, y0 + m(9.6), p.brick, p.trav);
  edgesOf(ring).forEach((e, i) => {
    band(s, e, y0 + m(9), m(0.6), 0.24, p.trav); band(s, e, y0 + m(5.6), m(0.4), 0.14, p.trav);
    const door = i % 2 === 0;
    opening(s, e, { at: e.length / 2, y: y0 + m(door ? 0.15 : 1), width: m(door ? 2.6 : 2.2), height: m(door ? 4.4 : 3.4), head: "round", glass: door ? p.wood : p.red, frame: p.trav, arcSteps: 5 });
    opening(s, e, { at: e.length / 2, y: y0 + m(6.4), width: m(1.8), height: m(2), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 4 });
    for (const at of [0.3, e.length - 0.3]) pilaster(s, e, at, y0, m(9), m(0.7), 0.2, p.brick);
  });
  pyramid(s, polygon(f.cx, f.cz, m(r + 0.5), 8, f.yaw + Math.PI / 8), y0 + m(9.6), y0 + m(13.4), p.roof, [f.cx, f.cz]);
  lathe(s, f.cx, f.cz, [[m(0.3), y0 + m(13)], [m(0.7), y0 + m(13.8)], [m(0.2), y0 + m(14.8)], [0, y0 + m(15)]], 8, p.gilt);
  stepsDown(s, map, f, y0 + m(0.15), f.halfU * CITY_UNIT, 0, "u+", 5, p.trav);
  return y0 + OCTAGON_PINCIUS_TOP;
}

export type QuirinalDomus = "valentini" | "betitii" | "lucinae" | "fulvii" | "nummiorum" | "vectii";
interface DomusLook { wall: "brick" | "stucco" | "tufa"; order: "corinthian" | "ionic" | "tuscan"; shaft: "marble" | "stucco" | "granite" | "giallo"; shops: number; hall: "apse" | "gable"; water: "round" | "long"; figure: StatuePose; upper: boolean }
/** What makes each house its own: its wall, its columns, the shops on its front, its great room and its fountain. */
const HOUSES: Readonly<Record<QuirinalDomus, DomusLook>> = {
  valentini: { wall: "brick", order: "corinthian", shaft: "granite", shops: 2, hall: "apse", water: "round", figure: "draped", upper: true },
  betitii: { wall: "stucco", order: "corinthian", shaft: "giallo", shops: 0, hall: "apse", water: "long", figure: "orator", upper: false },
  lucinae: { wall: "brick", order: "tuscan", shaft: "stucco", shops: 4, hall: "gable", water: "round", figure: "draped", upper: true },
  fulvii: { wall: "stucco", order: "ionic", shaft: "marble", shops: 2, hall: "gable", water: "long", figure: "armed", upper: true },
  nummiorum: { wall: "brick", order: "corinthian", shaft: "marble", shops: 0, hall: "apse", water: "long", figure: "athlete", upper: true },
  vectii: { wall: "tufa", order: "tuscan", shaft: "stucco", shops: 4, hall: "gable", water: "round", figure: "orator", upper: false },
};

/** A great town house: a street range with the door between shops, a columned garden court and the reception hall. */
export function drawQuirinalDomus(s: CitySolids, map: CityMap, b: MapBuilding, kind: QuirinalDomus): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), o = HOUSES[kind], U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, wall: Material = p[o.wall];
  const front = Math.min(8, U * 0.42), back = Math.min(9, U * 0.46), side = Math.min(5, V * 0.34), rows = o.upper ? [[1.7, 1.1, 1.8], [5.8, 1.1, 1.6]] as const : [[2.2, 1.2, 1.9]] as const;
  retainingPlinth(s, map, outer, y0, p.tufa);
  cap(s, outer, y0 + m(0.12), p.floor, 0.95);
  range(s, f, y0, [-U, -U + front, -V, V], o.upper ? 8.8 : 5.8, p, { wall, rows, pitchM: 3.6, rise: 1.8, doorM: o.shops ? V : 2.2 });
  for (const v of EACH) range(s, f, y0, v < 0 ? [-U + front, U - back, -V, -V + side] : [-U + front, U - back, V - side, V], 5.2, p, { wall, rows: [[2.6, 1, 1.3]], pitchM: 3.6, rise: 1.2 });
  range(s, f, y0, [U - back, U, -V, V], 7.4, p, { wall: p.stucco, rows: [[3.6, 1.5, 2.4]], pitchM: 4.2, rise: 2.4, lit: true });
  const cu0 = -U + front, cu1 = U - back, cv = V - side, mid = (cu0 + cu1) / 2, long = cu1 - cu0;
  if (o.hall === "apse") { const r = Math.min(3.2, V * 0.3), ring = arcAt(f, cu1, 0, r, 90, 270, 8); prism(s, ring, y0, y0 + m(6), p.stucco, p.roof); pyramid(s, arcAt(f, cu1, 0, r + 0.2, 90, 270, 8), y0 + m(6), y0 + m(7.6), p.roof, f.at(m(cu1), 0)); }
  // The garden court: columns on both sides, box hedges, the fountain and its statue.
  if (long > 6 && cv > 3) {
    cap(s, rectAt(f, cu0, cu1, -cv, cv), y0 + m(0.18), "#7f9a5f", 0.96);
    const n = Math.max(3, Math.round(long / 3) + 1);
    for (const v of EACH) {
      ancientColumnRow(s, f.at(m(cu0 + 0.6), m(v * (cv - 1.6))), f.at(m(cu1 - (o.hall === "apse" ? 0.8 : 0.6)), m(v * (cv - 1.6))), n, y0 + m(0.12), m(3.4), m(0.21), o.order, p[o.shaft], p.marble, f.yaw);
      block(mid, v * (cv - 1.6), 3.52, long, 0.5, 0.42, p.marble); block(mid, v * (cv - 0.9), 3.94, long, 2, 0.2, p.roof);
      block(mid - 0.6, v * (cv - 2.7), 0.18, long * 0.6, 0.6, 0.6, p.hedge);
    }
    const wu = o.hall === "apse" ? mid - 1.2 : mid;
    if (o.water === "round") { const [x, z] = f.at(m(wu), 0); lathe(s, x, z, [[m(1.5), y0 + m(0.18)], [m(1.5), y0 + m(0.8)], [m(1.25), y0 + m(0.8)], [m(1.25), y0 + m(0.6)]], 16, p.marble); cap(s, polygon(x, z, m(1.25), 16), y0 + m(0.62), p.water); }
    else { block(wu, 0, 0.18, long * 0.44, 1.8, 0.55, p.marble); block(wu, 0, 0.62, long * 0.44 - 0.5, 1.3, 0.14, p.water); }
    standingStatue(s, { at: f.at(m(cu0 + 1.4), 0), y: y0 + m(0.18), yaw: f.yaw, heightM: 1.7, pose: o.figure, body: p.marble, pedestalH: 0.8, pedestalStone: p.trav });
  }
  // The street door with its pillars and the shops beside it under an awning.
  const [street] = edgesOf(rectAt(f, -U, U, -V, V)).filter((e) => e.n[0] * f.u[0] + e.n[1] * f.u[1] < -0.9);
  if (street) {
    const c = street.length / 2;
    opening(s, street, { at: c, y: y0 + m(0.12), width: m(1.9), height: m(3.1), head: "square", glass: p.wood, frame: p.marble });
    for (const at of [-1.5, 1.5]) pilaster(s, street, c + m(at), y0, m(3.5), m(0.42), 0.18, p.trav);
    band(s, street, y0 + m(3.5), m(0.45), 0.34, p.marble, c - m(2.1), c + m(2.1));
    const each = (V - 2.6) / Math.max(1, o.shops / 2);
    for (let i = 0; i < o.shops / 2; i++) for (const k of EACH) {
      const at = c + m(k * (2.6 + (i + 0.5) * each));
      opening(s, street, { at, y: y0 + m(0.12), width: m(Math.min(2.6, each * 0.7)), height: m(2.7), head: "square", glass: p.dark, frame: p.wood });
      band(s, street, y0 + m(3), m(0.12), 1.2, i % 2 ? p.red : "#c9b58a", at - m(each * 0.42), at + m(each * 0.42));
    }
  }
  stepsDown(s, map, f, y0 + m(0.12), -U, 0, "u-", 2.6, p.trav);
  return y0 + QUIRINAL_DOMUS_TOP;
}
