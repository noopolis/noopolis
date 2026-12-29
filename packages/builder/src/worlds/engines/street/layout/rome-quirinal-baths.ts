// AD 320 bath exteriors of the Quirinal and the Viminal (Regiones VI and VII): the Baths of Diocletian with their
// exedra, two libraries, two round corner halls and cistern, the Baths of Constantine and three smaller waterworks.
// The hot rooms look south-west to the sun, the open pool north-east. Pure CitySolids.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow } from "./ancient-orders.ts";
import { recliningRiverGod, standingStatue } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, lathe, opening, polygon, prism, pyramid, retainingPlinth, ridgeRoof, walls, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { range } from "./rome-esquiline-b-gardens.ts";
import { arcAt, blocksOn, gabledHall, m, rectAt, romePaints, stepsDown, type RomePaints } from "./rome-esquiline-b-kit.ts";

export const DIOCLETIANI_TOP = m(34);
export const EXEDRA_DIOCLETIANI_TOP = m(14);
export const BIBLIOTHECA_DIOCLETIANI_TOP = m(18);
export const ROTUNDA_DIOCLETIANI_TOP = m(24);
export const BOTTE_TOP = m(10);
export const CONSTANTINIANAE_TOP = m(26);
export const NOVATI_TOP = m(15);
export const NAERATII_TOP = m(12);
export const PISCINAE_TEPULAE_TOP = m(9);

const SAND = "#d8c08c";
const EACH = [-1, 1] as const;

/** A great cross-vaulted hall u0..u1 by v0..v1: one gabled bay a vault, each with a half-round window at both ends. */
function vaultedHall(s: CitySolids, f: LandmarkFrame, y0: number, box: readonly [number, number, number, number], bays: number, eaveM: number, riseM: number, windowM: number, p: RomePaints): void {
  const [u0, u1, v0, v1] = box, bay = (u1 - u0) / bays;
  walls(s, rectAt(f, ...box), y0, y0 + m(eaveM), p.stucco);
  for (let i = 0; i < bays; i++) {
    const ring = rectAt(f, u0 + i * bay, u0 + (i + 1) * bay, v0, v1);
    ridgeRoof(s, ring, y0 + m(eaveM), m(riseM), p.roof, p.stucco);
    for (const e of edgesOf(ring)) {
      if (Math.abs(e.n[0] * f.v[0] + e.n[1] * f.v[1]) < 0.9) continue;
      band(s, e, y0 + m(eaveM - 0.7), m(0.7), 0.2, p.trav);
      opening(s, e, { at: e.length / 2, y: y0 + m(eaveM - 1.4 - windowM), width: m(windowM * 1.7), height: m(windowM), head: "round", glass: illuminated(p.dark, true), frame: p.trav, mullions: 2, arcSteps: 8 });
    }
  }
}

/** Exercise court: sand, a portico along three sides and marble athletes. */
function palaestra(s: CitySolids, f: LandmarkFrame, y0: number, box: readonly [number, number, number, number], p: RomePaints): void {
  const [u0, u1, v0, v1] = box, block = blocksOn(s, f, y0), d = 4.6;
  cap(s, rectAt(f, ...box), y0 + m(0.24), SAND, 1);
  for (const v of EACH) {
    const at = v < 0 ? v0 + d : v1 - d, n = Math.round((u1 - u0 - 2 * d) / 4) + 1;
    ancientColumnRow(s, f.at(m(u0 + d), m(at)), f.at(m(u1 - d), m(at)), n, y0 + m(0.24), m(5.6), m(0.36), "corinthian", p.giallo, p.marble, f.yaw);
    block((u0 + u1) / 2, at, 5.84, u1 - u0 - 2 * d + 1, 0.8, 0.7, p.marble);
    prism(s, rectAt(f, u0, u1, Math.min(at, v < 0 ? v0 : v1), Math.max(at, v < 0 ? v0 : v1)), y0 + m(6.54), y0 + m(6.9), p.roof, p.roof);
  }
  for (const k of [0.25, 0.5, 0.75]) standingStatue(s, { at: f.at(m(u0 + (u1 - u0) * k), m((v0 + v1) / 2)), y: y0 + m(0.24), yaw: f.yaw + Math.PI / 2, heightM: 2.3, pose: "athlete", body: p.marble, pedestalH: 1.1, pedestalStone: p.trav });
}

/** Thermae Diocletiani (AD 298 to 306), the block of 244 by 137 m: the three vaults of the cold hall in the middle, the
 *  open pool with its columned front to the north-east, the warm rooms and the hot hall with three apses to the
 *  south-west, an exercise court at each end. */
export function drawThermaeDiocletiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, tall = [[2.6, 2.6, 5], [9.6, 2.4, 2.6]] as const;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.15), p.floor, 0.96);
  for (const e of EACH) {
    const flip = (u0: number, u1: number, v0: number, v1: number): readonly [number, number, number, number] => (e > 0 ? [u0, u1, v0, v1] : [-u1, -u0, v0, v1]);
    range(s, f, y0, flip(46, U, -V, -40), 14, p, { wall: p.stucco, rows: tall, pitchM: 7, rise: 4, lit: true });
    range(s, f, y0, flip(U - 11, U, -40, 26), 14, p, { wall: p.stucco, rows: tall, pitchM: 7, rise: 2.6, lit: true });
    range(s, f, y0, flip(46, 60, -40, 26), 15, p, { wall: p.stucco, rows: tall, pitchM: 7, rise: 3, lit: true });
    range(s, f, y0, flip(60, U, 26, V - 14), 14, p, { wall: p.stucco, rows: tall, pitchM: 7, rise: 4, lit: true });
    range(s, f, y0, flip(18, 60, 38, V - 8), 16, p, { wall: p.stucco, rows: [[3, 4.2, 8.5]], pitchM: 9, rise: 4, lit: true });
    palaestra(s, f, y0, flip(60, U - 11, -40, 26), p);
    // The light courts beside the warm hall, with a round basin each.
    const [x, z] = f.at(m(e * 36), m(26));
    lathe(s, x, z, [[m(4), y0 + m(0.15)], [m(4), y0 + m(0.9)], [m(3.5), y0 + m(0.9)], [m(3.5), y0 + m(0.6)]], 16, p.marble);
    cap(s, polygon(x, z, m(3.5), 16), y0 + m(0.62), p.water);
    // The buttresses that carry the thrust of the great vaults over the roofs.
    for (const u of [15, 45]) for (const v of [-16.5, 16.5]) { block(e * u, v, 0, 2.8, 5, 22, p.stucco); block(e * u, v, 22, 3.2, 5.4, 0.6, p.trav); }
  }
  vaultedHall(s, f, y0, [-45, 45, -14, 14], 3, 26, 5.6, 9.5, p);
  // The warm hall and the hot hall in line behind it, the half domes of the hot hall on three sides.
  gabledHall(s, f, y0, [-12, 12, 14, 38], 18, 4, p, { wall: p.stucco, sillM: 10, windowM: [4, 5.4], pitchM: 8, lit: true });
  vaultedHall(s, f, y0, [-18, 18, 38, V - 8], 1, 24, 6, 10, p);
  for (const [cu, cv, from] of [[0, V - 8, 0], [18, 49, -90], [-18, 49, 90]] as const) {
    const r = cv > 50 ? 7.8 : 6.4, ring = arcAt(f, cu, cv, r, from, from + 180, 12), top = cv > 50 ? 17 : 19;
    prism(s, ring, y0, y0 + m(top), p.stucco, p.roof);
    pyramid(s, arcAt(f, cu, cv, r + 0.4, from, from + 180, 12), y0 + m(top), y0 + m(top + 4), p.roof, f.at(m(cu), m(cv)));
    edgesOf(ring).forEach((e, i) => { if (e.length < m(r) && i % 3 === 1) opening(s, e, { at: e.length / 2, y: y0 + m(5), width: m(1.5), height: m(7), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 4 }); });
  }
  // The open pool: 90 m of water before a columned stage front of two orders with gods in its niches.
  block(0, -40, 0.15, 90, 44, 0.75, p.marble); block(0, -40, 0.86, 88, 42, 0.1, p.water);
  block(0, -V + 2, 0, 92, 4, 17, p.stucco); block(0, -V + 2, 17, 93, 5, 0.9, p.trav);
  block(0, -16, 0, 90, 3, 17.4, p.stucco); block(0, -17.2, 8.6, 90, 2.4, 0.8, p.marble); block(0, -17.2, 17.4, 91, 3.4, 0.9, p.marble);
  for (let i = 0; i < 16; i++) {
    const u = -42 + i * 5.6, [x, z] = f.at(m(u), m(-18));
    for (const [h, high, r] of [[0.9, 7.7, 0.46], [9.4, 6.6, 0.38]] as const) ancientColumnRow(s, [x, z], f.at(m(u + 0.01), m(-18)), 2, y0 + m(h), m(high), m(r), "corinthian", h < 2 ? p.pink : p.porphyry, p.marble, f.yaw);
    if (i < 15) {
      block(u + 2.8, -17.55, 2.4, 2.6, 0.12, 4.6, p.red);
      if (i % 2) standingStatue(s, { at: f.at(m(u + 2.8), m(-18.1)), y: y0 + m(2.2), yaw: f.yaw - Math.PI / 2, heightM: 2.6, pose: i % 4 === 1 ? "draped" : "athlete", attribute: i % 4 === 1 ? "patera" : "spear", body: p.marble, accent: p.gilt });
    }
  }
  // Doors at the two ends and between the pool and the corner halls.
  for (const e of edgesOf(rectAt(f, -U, U, -V, V))) {
    const long = Math.abs(e.n[0] * f.v[0] + e.n[1] * f.v[1]) > 0.9;
    for (const at of long && e.n[0] * f.v[0] + e.n[1] * f.v[1] < 0 ? [m(U - 84), e.length - m(U - 84)] : long ? [] : [e.length / 2]) {
      opening(s, e, { at, y: y0 + m(0.15), width: m(4.4), height: m(7.4), head: "round", glass: p.wood, frame: p.marble, arcSteps: 6 });
    }
  }
  for (const e of EACH) { stepsDown(s, map, f, y0 + m(0.15), e * 84, -V, "v-", 9, p.trav); stepsDown(s, map, f, y0 + m(0.15), e * U, 0, e > 0 ? "u+" : "u-", 9, p.trav); }
  return y0 + DIOCLETIANI_TOP;
}

/** The great exedra of the outer precinct: a theatre-like curve of brick with niches, five steps of seats inside and an
 *  open arcade above, where people watched games in the gardens before the hot hall. */
export function drawExedraDiocletiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], y0 = landmarkBaseY(map, b), p = romePaints();
  retainingPlinth(s, map, outer, y0, p.brick);
  prism(s, outer, y0, y0 + m(9.6), p.brick, p.trav);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(4.8), m(0.5), 0.2, p.trav);
    band(s, e, y0 + m(9.1), m(0.7), 0.3, p.trav);
    if (e.length < m(4)) continue;
    opening(s, e, { at: e.length / 2, y: y0 + m(0.4), width: m(2.6), height: m(3.8), head: "round", glass: p.dark, frame: p.trav, arcSteps: 5 });
    opening(s, e, { at: e.length / 2, y: y0 + m(5.8), width: m(2.2), height: m(2.8), head: "round", glass: p.dark, frame: p.trav, arcSteps: 4 });
    // The open gallery on the top: short piers under a light beam.
    for (const k of [0.08, 0.92]) {
      const x = e.a[0] + e.u[0] * e.length * k - e.n[0] * m(0.7), z = e.a[1] + e.u[1] * e.length * k - e.n[1] * m(0.7);
      s.box(x, y0 + m(9.6), z, m(0.6), m(2.8), m(0.6), p.marble, Math.atan2(e.u[1], e.u[0]));
    }
    s.box(e.a[0] + e.u[0] * e.length / 2 - e.n[0] * m(0.7), y0 + m(12.4), e.a[1] + e.u[1] * e.length / 2 - e.n[1] * m(0.7), e.length * 1.02, m(0.7), m(0.9), p.trav, Math.atan2(e.u[1], e.u[0]));
  }
  return y0 + EXEDRA_DIOCLETIANI_TOP;
}

/** A library of the precinct: a tall hall with niches for the book cases and an apse, a columned porch to the gardens. */
export function drawBibliothecaDiocletiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, front = -V;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.15), p.trav, 0.96);
  gabledHall(s, f, y0, [-U + 12, U - 12, -V + 7, V], 13, 4.2, p, { wall: p.stucco, sillM: 7.4, windowM: [2.6, 4.2], pitchM: 6.4, lit: true });
  for (const e of EACH) range(s, f, y0, e > 0 ? [U - 12, U, -V + 7, V - 3] : [-U, -U + 12, -V + 7, V - 3], 8, p, { wall: p.stucco, rows: [[3, 1.8, 3.2]], pitchM: 5, rise: 2.4, lit: true });
  ancientColumnRow(s, f.at(m(-U + 1), m(front + 1)), f.at(m(U - 1), m(front + 1)), 14, y0 + m(0.15), m(6), m(0.4), "corinthian", p.granite, p.marble, f.yaw);
  block(0, front + 1, 6.15, 2 * U - 1, 1, 0.8, p.marble);
  prism(s, rectAt(f, -U + 0.3, U - 0.3, front + 0.4, front + 7), y0 + m(6.95), y0 + m(7.35), p.roof, p.roof);
  for (const u of [-10, 0, 10]) { block(u, front + 6.9, 0.15, u ? 2.4 : 3.4, 0.2, u ? 4.2 : 5.2, p.bronze); }
  for (const e of EACH) standingStatue(s, { at: f.at(m(e * 5), m(front + 5.6)), y: y0 + m(0.15), yaw: f.yaw - Math.PI / 2, heightM: 2.2, pose: e < 0 ? "armed" : "draped", attribute: e < 0 ? "spear-shield" : "scroll", headgear: e < 0 ? "helmet" : "none", body: p.marble, accent: p.gilt, pedestalH: 1, pedestalStone: p.trav });
  stepsDown(s, map, f, y0 + m(0.15), 0, front, "v-", 2 * U - 4, p.trav);
  return y0 + BIBLIOTHECA_DIOCLETIANI_TOP;
}

/** A round corner hall of the precinct wall (the western one is a church today): a brick drum under a stepped dome. */
export function drawRotundaDiocletiani(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), r = Math.min(f.halfU, f.halfV) * CITY_UNIT - 0.6;
  retainingPlinth(s, map, outer, y0, p.brick);
  lathe(s, f.cx, f.cz, [[m(r), y0], [m(r), y0 + m(13)], [m(r + 0.4), y0 + m(13)], [m(r + 0.4), y0 + m(13.8)], [m(r - 0.9), y0 + m(13.8)], [m(r - 0.9), y0 + m(15.2)], [m(r - 2.2), y0 + m(15.2)], [m(r * 0.72), y0 + m(18.4)], [m(r * 0.44), y0 + m(20.8)], [m(r * 0.2), y0 + m(21.8)]], 24, p.brick, f.yaw);
  cap(s, polygon(f.cx, f.cz, m(r * 0.2), 24, f.yaw), y0 + m(21.8), p.dark);
  edgesOf(polygon(f.cx, f.cz, m(r), 24, f.yaw)).forEach((e, i) => {
    band(s, e, y0 + m(6.6), m(0.5), 0.14, p.trav);
    if (i % 3 !== 0) return;
    const door = i % 6 === 0;
    opening(s, e, { at: e.length / 2, y: y0 + m(door ? 0 : 1.6), width: m(door ? 2.6 : 2), height: m(door ? 5 : 3.6), head: "round", glass: door ? p.wood : p.dark, frame: p.trav, arcSteps: 5 });
    opening(s, e, { at: e.length / 2, y: y0 + m(8.4), width: m(2.2), height: m(3.4), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 5 });
  });
  return y0 + ROTUNDA_DIOCLETIANI_TOP;
}

/** The cistern of the baths (later called the Botte di Termini): a long trapezoid of brick buttresses with a flat mortar
 *  roof, filled by a branch of the Aqua Marcia at its broad end. */
export function drawBotteTermini(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], y0 = landmarkBaseY(map, b), p = romePaints();
  retainingPlinth(s, map, outer, y0, p.brick);
  prism(s, outer, y0, y0 + m(7.4), p.brick, p.coccio);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(6.8), m(0.6), 0.2, p.trav);
    const n = Math.max(2, Math.floor(e.length / m(5)));
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) * e.length) / n, x = e.a[0] + e.u[0] * at + e.n[0] * m(0.3), z = e.a[1] + e.u[1] * at + e.n[1] * m(0.3);
      s.box(x, y0, z, m(1.2), m(6.8), m(0.8), p.brick, Math.atan2(e.u[1], e.u[0]));
      if (i) opening(s, e, { at: (i * e.length) / n, y: y0 + m(4.6), width: m(0.8), height: m(1.1), head: "round", glass: p.dark, frame: p.trav, arcSteps: 3 });
    }
  }
  return y0 + BOTTE_TOP;
}

/** Thermae Constantinianae (about AD 315), squeezed on to the hill between the older streets: a cold hall of three bays,
 *  the round hot room to the south, and the great stair court to the west. */
export function drawThermaeConstantinianae(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, rows = [[2.4, 2.2, 4.4]] as const;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.15), p.floor, 0.96);
  range(s, f, y0, [-U, U, -V, -V + 9], 10, p, { wall: p.stucco, rows, pitchM: 6, rise: 2.6, doorM: 4, lit: true });
  for (const e of EACH) {
    range(s, f, y0, e > 0 ? [U - 9, U, -V + 9, V] : [-U, -U + 9, -V + 9, V], 10, p, { wall: p.stucco, rows, pitchM: 6, rise: 2.4, lit: true });
    range(s, f, y0, e > 0 ? [31, U - 9, 8, 26] : [-U + 9, -31, 8, 26], 12, p, { wall: p.stucco, rows, pitchM: 6, rise: 3, lit: true });
    range(s, f, y0, e > 0 ? [14, 32, 26, V - 6] : [-32, -14, 26, V - 6], 13, p, { wall: p.stucco, rows: [[2.6, 3, 6.4]], pitchM: 7, rise: 3, lit: true });
    palaestra(s, f, y0, e > 0 ? [32, U - 9, -V + 12, 7] : [-U + 9, -32, -V + 12, 7], p);
    recliningRiverGod(s, f.at(m(e * 14), m(-21.2)), y0 + m(0.9), f.yaw + Math.PI, 4.2, p.marble, p.water, p.gilt);
  }
  vaultedHall(s, f, y0, [-31, 31, -18, 6], 3, 18, 4.4, 6.6, p);
  gabledHall(s, f, y0, [-10, 10, 6, 26], 14, 3, p, { wall: p.stucco, sillM: 8, windowM: [2.6, 3.8], pitchM: 6, lit: true });
  // The pool in the north court, and the domed hot room with its ring of tall windows.
  block(0, -32, 0.15, 48, 20, 0.7, p.marble); block(0, -32, 0.82, 46, 18, 0.1, p.water);
  const [cx, cz] = f.at(0, m(38)), r = 13.4;
  lathe(s, cx, cz, [[m(r), y0], [m(r), y0 + m(16)], [m(r + 0.4), y0 + m(16)], [m(r + 0.4), y0 + m(16.8)], [m(r - 1), y0 + m(16.8)], [m(r - 1), y0 + m(18)], [m(r * 0.74), y0 + m(21.4)], [m(r * 0.44), y0 + m(23.6)], [m(r * 0.18), y0 + m(24.6)]], 24, p.stucco, f.yaw);
  cap(s, polygon(cx, cz, m(r * 0.18), 24, f.yaw), y0 + m(24.6), p.dark);
  edgesOf(polygon(cx, cz, m(r), 24, f.yaw)).forEach((e, i) => { if (i % 2 && e.n[0] * f.v[0] + e.n[1] * f.v[1] > -0.4) opening(s, e, { at: e.length / 2, y: y0 + m(4), width: m(2.4), height: m(9), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 5 }); });
  const [door] = edgesOf(rectAt(f, -U, U, -V, V)).filter((e) => e.n[0] * f.v[0] + e.n[1] * f.v[1] < -0.9);
  if (door) opening(s, door, { at: door.length / 2, y: y0 + m(0.15), width: m(4.4), height: m(6.6), head: "round", glass: p.wood, frame: p.marble, arcSteps: 6 });
  // Constantine and his sons in marble before the door (they stand on the Capitoline and at the Lateran today).
  for (const [u, attribute] of [[-7.6, "sceptre"], [7.6, "spear"]] as const) standingStatue(s, { at: f.at(m(u), m(-V - 1.4)), y: y0 + m(0.15), yaw: f.yaw - Math.PI / 2, heightM: 3, pose: "armed", attribute, headgear: "diadem", body: p.marble, pedestalH: 1.4, pedestalStone: p.trav });
  stepsDown(s, map, f, y0 + m(0.15), 0, -V + 0.45, "v-", 12, p.trav);
  return y0 + CONSTANTINIANAE_TOP;
}

/** Thermae Novati on the Viminal: a long hall with an apse beside a row of low heated rooms and a stoke yard. */
export function drawThermaeNovati(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.12), p.floor, 0.96);
  gabledHall(s, f, y0, [-U, U - 7, -V, 2], 10, 3, p, { sillM: 5, windowM: [2, 3], pitchM: 5.4, lit: true, apse: 6 });
  range(s, f, y0, [-U + 4, U - 14, 2, V], 6.4, p, { rows: [[2, 1.4, 2.4]], pitchM: 4.6, rise: 1.8, lit: true });
  for (const u of [U - 11, U - 5]) { block(u, V - 4, 0.12, 4, 4, 3.8, p.brick); block(u, V - 4, 3.92, 4.5, 4.5, 0.35, p.roof); block(u, V - 3, 4.2, 1.1, 1.1, 5, p.brick); }
  const west = edgesOf(rectAt(f, -U, U - 7, -V, 2)).find((e) => e.n[0] * f.u[0] + e.n[1] * f.u[1] < -0.9);
  if (west) opening(s, west, { at: west.length / 2, y: y0 + m(0.12), width: m(2.6), height: m(4.4), head: "round", glass: p.wood, frame: p.marble, arcSteps: 5 });
  stepsDown(s, map, f, y0 + m(0.12), -U, -V / 2 + 1, "u-", 6, p.trav);
  return y0 + NOVATI_TOP;
}

/** Balneum of Naeratius Cerealis beside the Esquiline: a private bath house round a small columned court. */
export function drawBalneumNaeratii(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.12), p.floor, 0.96);
  range(s, f, y0, [-U, 4, -V, V - 9], 7.4, p, { rows: [[2.2, 1.5, 2.8]], pitchM: 4.8, rise: 2.2, lit: true });
  range(s, f, y0, [U - 8, U, -V, V], 6, p, { wall: p.stucco, rows: [[1.8, 1.2, 2]], pitchM: 4.4, rise: 1.8, lit: true });
  const [cx, cz] = f.at(m(-U + 6.5), m(V - 5)), r = 5.8;
  lathe(s, cx, cz, [[m(r - 1), y0], [m(r - 1), y0 + m(7.6)], [m(r - 0.7), y0 + m(7.6)], [m(r - 0.7), y0 + m(8.1)], [m(r * 0.62), y0 + m(9.8)], [m(r * 0.3), y0 + m(10.8)], [0, y0 + m(11)]], 16, p.brick, f.yaw);
  ancientColumnRow(s, f.at(m(5.6), m(-V + 1)), f.at(m(5.6), m(V - 1)), 6, y0 + m(0.12), m(3.8), m(0.24), "ionic", p.marble, p.trav, f.yaw);
  block(5.6, 0, 3.92, 0.6, 2 * V - 1.4, 0.5, p.marble); block(4.8, 0, 4.42, 2.4, 2 * V - 1, 0.25, p.roof);
  block(12, 1, 0.12, 7, 9, 0.55, p.marble); block(12, 1, 0.58, 6.2, 8.2, 0.1, p.water);
  standingStatue(s, { at: f.at(m(12), m(-V + 3.4)), y: y0 + m(0.12), yaw: f.yaw + Math.PI / 2, heightM: 1.9, pose: "draped", headgear: "diadem", body: p.marble, pedestalH: 1, pedestalStone: p.trav });
  stepsDown(s, map, f, y0 + m(0.12), 12, V, "v+", 5, p.trav);
  return y0 + NAERATII_TOP;
}

/** The settling tanks of the Aqua Marcia, Tepula and Iulia inside the Porta Collina: two rows of low mortar vaults. */
export function drawPiscinaeTepulae(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, bay = (2 * U) / 7;
  retainingPlinth(s, map, outer, y0, p.brick);
  prism(s, outer, y0, y0 + m(5.4), p.brick, p.coccio);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(4.9), m(0.5), 0.14, p.trav);
    const n = Math.round(e.length / m(bay));
    for (let i = 0; i < n; i++) opening(s, e, { at: ((i + 0.5) * e.length) / n, y: y0 + m(2.6), width: m(1), height: m(1.4), head: "round", glass: p.dark, frame: p.trav, arcSteps: 3 });
  }
  // The keeper's door in the short side.
  const east = edgesOf(outer).find((e) => e.n[0] * f.u[0] + e.n[1] * f.u[1] > 0.9);
  if (east) opening(s, east, { at: east.length / 2, y: y0 + m(0.1), width: m(1.3), height: m(2.2), head: "square", glass: p.wood, frame: p.trav });
  stepsDown(s, map, f, y0 + m(0.1), U, 0, "u+", 2, p.trav);
  for (let i = 0; i < 7; i++) for (const v of EACH) ridgeRoof(s, rectAt(f, -U + i * bay + 0.3, -U + (i + 1) * bay - 0.3, v < 0 ? -V + 0.4 : 0.4, v < 0 ? -0.4 : V - 0.4), y0 + m(5.4), m(1.2), p.coccio, p.brick);
  for (const u of [-U + bay, 0, U - bay]) { block(u, 0, 5.4, 1.8, 2, 2.2, p.brick); block(u, 0, 7.6, 2.1, 2.3, 0.3, p.trav); }
  return y0 + PISCINAE_TEPULAE_TOP;
}
