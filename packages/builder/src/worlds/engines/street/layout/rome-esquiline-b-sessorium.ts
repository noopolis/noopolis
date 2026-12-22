// AD 320 Sessorium (Regio V, Ad Spem Veterem) landmark exteriors: the two great halls of the Sessorian Palace, the
// Amphitheatrum Castrense in the city wall, the baths of Helena with their cistern, the tomb of the baker Eurysaces
// and the domus of Aufidia Cornelia Valentinilla. Pure CitySolids.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { ancientColumn, ancientColumnRow } from "./ancient-orders.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import {
  band, cap, edgesOf, landmarkBaseY, lathe, opening, pilaster, polygon, prism, pyramid, retainingPlinth, ridgeRoof, type Edge, type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { eastFrame } from "./rome-aventine-plan-frame.ts";
import { blocksOn, gabledHall, m, rad, rectAt, romePaints, stepsAt, stepsDown } from "./rome-esquiline-b-kit.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const SESSORIAN_HALL_TOP = m(23);
export const SESSORIAN_AULA_TOP = m(23.5);
export const CASTRENSE_TOP = m(21);
export const THERMAE_HELENIANAE_TOP = m(20);
export const HELENA_CISTERN_TOP = m(9.5);
export const EURYSACES_TOP = m(11);
export const DOMUS_AUFIDIA_TOP = m(9.5);

/** The apsed hall of the Sessorian Palace: 36.5 by 21.8 m, tall windows between buttresses, a windowed apse to the east-south-east. */
export function drawSessorianHall(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, apse = 7.1, u1 = U - apse;
  retainingPlinth(s, map, outer, y0, p.brick);
  gabledHall(s, f, y0, [-U, u1, -V + 1.2, V - 1.2], 16.5, 4.8, p, { apse, sillM: 7, windowM: [3, 7], pitchM: 7.2, lit: true });
  for (const v of [-1, 1] as const) for (let i = 0; i <= 5; i++) {
    block(-U + 0.8 + (i * (u1 + U - 1.6)) / 5, v * (V - 0.6), 0, 1.6, 1.2, 13, p.brick);
    block(-U + 0.8 + (i * (u1 + U - 1.6)) / 5, v * (V - 0.6), 13, 1.8, 1.3, 0.4, p.trav);
  }
  const west = edgesOf(rectAt(f, -U, u1, -V + 1.2, V - 1.2)).find((e) => e.n[0] * f.u[0] + e.n[1] * f.u[1] < -0.9)!;
  for (const at of [-6, 0, 6]) opening(s, west, { at: west.length / 2 + m(at), y: y0, width: m(at ? 2.6 : 3.8), height: m(at ? 5 : 7), head: "round", glass: illuminated(p.dark, true), frame: p.marble, arcSteps: 5 });
  for (const at of [-3, 3]) opening(s, west, { at: west.length / 2 + m(at), y: y0 + m(9.6), width: m(2.6), height: m(4.6), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 5 });
  band(s, west, y0 + m(8.2), m(0.5), 0.16, p.trav);
  stepsDown(s, map, f, y0, -U, 0, "u-", 18, p.trav);
  return y0 + SESSORIAN_HALL_TOP;
}

/** The great aula of the palace (68 by 27 m), before Helena made it a church: a tall brick hall lit by twenty windows
 *  over a ground arcade, a columned porch on its west-north-west front. */
export function drawSessorianAula(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, u0 = -U + 5;
  retainingPlinth(s, map, outer, y0, p.brick);
  const hall = [u0, U, -V + 0.8, V - 0.8] as const, ring = rectAt(f, ...hall);
  gabledHall(s, f, y0, hall, 17, 5.2, p, { sillM: 10, windowM: [3, 5], pitchM: 11, lit: true });
  for (const e of edgesOf(ring)) {
    band(s, e, y0 + m(8.6), m(0.55), 0.18, p.trav);
    if (e.length < m(30)) continue;
    const n = 5;
    for (let i = 0; i < n; i++) {
      opening(s, e, { at: ((i + 0.5) * e.length) / n, y: y0, width: m(4.2), height: m(6.6), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 6 });
      stepsAt(s, map, y0, e, ((i + 0.5) * e.length) / n, 5, p.trav);
      pilaster(s, e, (i * e.length) / n + m(0.8), y0, m(16.4), m(1.5), 0.32, p.brick);
    }
  }
  // The porch: six grey granite columns under a lean-to of tiles, three doors behind.
  ancientColumnRow(s, f.at(m(-U + 0.7), m(-V + 2)), f.at(m(-U + 0.7), m(V - 2)), 6, y0, m(6), m(0.42), "corinthian", p.granite, p.marble, f.yaw);
  block(-U + 0.7, 0, 6, 1, 2 * V - 2.6, 0.8, p.marble);
  const roof = (u: number, v: number, h: number): Point3 => { const [x, z] = f.at(m(u), m(v)); return [x, y0 + m(h), z]; };
  s.face([roof(-U - 0.1, -V + 0.9, 6.8), roof(-U - 0.1, V - 0.9, 6.8), roof(u0, V - 0.9, 8.5), roof(u0, -V + 0.9, 8.5)], p.roof, 0.96);
  for (const v of [-1, 1]) s.face([roof(-U + 0.2, v * (V - 0.9), 6.8), roof(u0, v * (V - 0.9), 6.8), roof(u0, v * (V - 0.9), 8.5)], p.brick, 0.9);
  const west = edgesOf(ring).find((e) => e.n[0] * f.u[0] + e.n[1] * f.u[1] < -0.9)!;
  for (const at of [-7, 0, 7]) opening(s, west, { at: west.length / 2 + m(at), y: y0, width: m(at ? 2.4 : 3.4), height: m(at ? 4.4 : 5.6), head: "square", glass: illuminated(p.dark, true), frame: p.marble });
  stepsDown(s, map, f, y0, -U, 0, "u-", 2 * V - 3, p.trav);
  return y0 + SESSORIAN_AULA_TOP;
}

/** One strip round an oval seat bank: between two insets from the outer oval (metres) at two heights. */
function ovalStrip(s: CitySolids, f: LandmarkFrame, y0: number, a: number, c: number, from: readonly [number, number], to: readonly [number, number], color: Material, light: number, steps = 36): void {
  const p = (i: number, [inset, h]: readonly [number, number]): Point3 => {
    const t = ((i + 0.5) * 2 * Math.PI) / steps, [x, z] = f.at(m((a - inset) * Math.cos(t)), m((c - inset) * Math.sin(t)));
    return [x, y0 + m(h), z];
  };
  for (let i = 0; i < steps; i++) s.face([p(i, from), p(i + 1, from), p(i + 1, to), p(i, to)], color, light + 0.1 * Math.cos((i * 2 * Math.PI) / steps));
}

/** The gate of the Castrense: the arch of its outer ring that looks to the city along the long axis. */
export function castrenseGate(outer: readonly Point2[]): Edge {
  const f = eastFrame(outer), k = f.u[1] > 0 ? -1 : 1, toCity = (e: Edge): number => (e.n[0] * f.u[0] + e.n[1] * f.u[1]) * k;
  return edgesOf(outer).reduce((best, e) => (toCity(e) > toCity(best) ? e : best));
}

/** Amphitheatrum Castrense (early 3rd c.): the brick court amphitheatre, 88 by 75.8 m, three orders high. Its south half
 *  has been a bastion of the Aurelian Wall since AD 275, the arches there walled up; the north half stays open to the city,
 *  on steps, with the gate of the long axis in its middle. */
export function drawAmphitheatrumCastrense(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints();
  const a = f.halfU * CITY_UNIT, c = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.brick);
  const gate = castrenseGate(outer);
  for (const e of edgesOf(outer)) {
    // The city lies to the north (-z), the open country to the south.
    const walled = e.n[1] > -0.12, at = e.length / 2, isGate = e.a === gate.a;
    opening(s, e, { at, y: y0, width: m(isGate ? 4.2 : 3.6), height: m(isGate ? 6.6 : 6), head: "round", glass: walled ? p.brick : p.dark, frame: isGate ? p.marble : p.trav, arcSteps: 5 });
    if (!walled) stepsAt(s, map, y0, e, at, e.length * CITY_UNIT * 1.07, p.trav, false);
    if (isGate) {
      for (const side of [-1, 1]) {
        pilaster(s, e, at + m(side * 2.65), y0, m(7.4), m(0.6), 0.3, p.marble);
        // The two leaves stand open against the piers.
        const k = at + m(side * 2.15);
        s.box(e.a[0] + e.u[0] * k + e.n[0] * m(1), y0, e.a[1] + e.u[1] * k + e.n[1] * m(1), m(1.9), m(4.6), m(0.12), p.wood, Math.atan2(e.n[1], e.n[0]));
      }
      band(s, e, y0 + m(7.1), m(1.6), 0.42, p.marble);
    }
    opening(s, e, { at, y: y0 + m(9.4), width: m(3.2), height: m(4.8), head: "round", glass: walled ? p.brick : p.dark, frame: p.trav, arcSteps: 5 });
    opening(s, e, { at, y: y0 + m(16.4), width: m(1.3), height: m(1.8), head: "square", glass: p.dark, frame: p.trav });
    // Engaged Corinthian half columns of moulded brick below, flat pilasters above.
    const [x, z] = [e.a[0] + e.n[0] * m(0.1), e.a[1] + e.n[1] * m(0.1)];
    ancientColumn(s, x, y0, z, m(0.55), m(7.6), "corinthian", p.brick, p.trav, Math.atan2(e.u[1], e.u[0]));
    pilaster(s, e, m(0.45), y0 + m(8.8), m(6), m(0.9), 0.14, p.brick);
  }
  for (const [h, high, out] of [[7.6, 0.9, 0.34], [14.8, 0.8, 0.26], [19, 0.6, 0.2]] as const) {
    for (const [from, to, light] of [[[0, h], [-out, h], 0.66], [[-out, h], [-out, h + high], 0.88], [[-out, h + high], [0, h + high], 1]] as const) ovalStrip(s, f, y0, a, c, from, to, p.trav, light);
  }
  // The outer wall, the top walk, the seats in two banks and the podium round the sand.
  ovalStrip(s, f, y0, a, c, [0, 0], [0, 19.6], p.brick, 0.84);
  ovalStrip(s, f, y0, a, c, [0, 19.6], [1.4, 19.6], p.trav, 1);
  ovalStrip(s, f, y0, a, c, [1.4, 19.6], [1.4, 15], p.brick, 0.8);
  const banks = [[1.4, 15, 9, 9.2, 6], [10.2, 8.4, 17.4, 2.9, 7]] as const;
  for (const [i0, h0, i1, h1, rows] of banks) for (let k = 0; k < rows; k++) {
    const inset = i0 + ((i1 - i0) * k) / rows, next = i0 + ((i1 - i0) * (k + 1)) / rows, h = h0 + ((h1 - h0) * k) / rows, low = h0 + ((h1 - h0) * (k + 1)) / rows;
    ovalStrip(s, f, y0, a, c, [inset, h], [next, h], k % 2 ? p.trav : p.rough, 0.96);
    ovalStrip(s, f, y0, a, c, [next, h], [next, low], p.trav, 0.78);
  }
  ovalStrip(s, f, y0, a, c, [9, 9.2], [10.2, 9.2], p.marble, 1);
  ovalStrip(s, f, y0, a, c, [10.2, 9.2], [10.2, 8.4], p.marble, 0.84);
  ovalStrip(s, f, y0, a, c, [17.4, 2.9], [18.6, 2.9], p.marble, 1);
  ovalStrip(s, f, y0, a, c, [18.6, 2.9], [18.6, 0.2], p.marble, 0.8);
  cap(s, Array.from({ length: 36 }, (_, i): Point2 => f.at(m((a - 18.6) * Math.cos(rad(i * 10 + 5))), m((c - 18.6) * Math.sin(rad(i * 10 + 5))))), y0 + m(0.2), "#d8c08c", 1);
  // Gates on the long axis, the imperial box over the short one.
  const block = blocksOn(s, f, y0);
  for (const e of [-1, 1] as const) { block(e * (a - 13.6), 0, 0.2, 10.4, 5, 4.4, p.trav); block(e * (a - 18.45), 0, 0.2, 0.9, 3.4, 3.4, p.wood); }
  block(0, c - 13.6, 2.9, 11, 7.4, 3.4, p.marble);
  for (const u of [-4.8, -1.6, 1.6, 4.8]) { const [x, z] = f.at(m(u), m(c - 16.6)); ancientColumn(s, x, y0 + m(6.3), z, m(0.24), m(3), "corinthian", p.porphyry, p.gilt, f.yaw); }
  block(0, c - 14.6, 9.3, 11, 5, 0.5, p.gilt);
  return y0 + CASTRENSE_TOP;
}

/** Metres along the long axis from the middle of the Baths of Helena to the gap that leads into their court. */
export const THERMAE_DOOR_U = -8.5;

/** Thermae Helenianae: a bath block of the early 3rd century that Helena restored: a tall cross-vaulted cold hall, a round
 *  hot room to the south, a columned exercise court on the east and the stoke yards with their flues. */
export function drawThermaeHelenianae(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, outer, y0 + m(0.15), p.floor, 0.96);
  // Low ranges round the block, open to the east where the court lies.
  for (const [u0, u1, v0, v1, h] of [[-U + 9, U, -V, -V + 7, 7], [U - 7, U, -V + 7, V, 7], [-U + 9, -U + 16, -V + 7, V - 13, 6.4], [-4, U - 7, V - 6, V, 6.2]] as const) {
    const ring = rectAt(f, u0, u1, v0, v1);
    prism(s, ring, y0, y0 + m(h), p.brick, p.roof);
    for (const e of edgesOf(ring)) {
      band(s, e, y0 + m(h - 0.5), m(0.5), 0.12, p.trav);
      const n = Math.floor(e.length / m(5.4));
      for (let i = 0; i < n; i++) opening(s, e, { at: ((i + 0.5) * e.length) / n, y: y0 + m(2.4), width: m(1.8), height: m(2.8), head: "round", glass: illuminated(p.dark, i % 4 === 1), frame: p.trav, arcSteps: 4 });
    }
  }
  gabledHall(s, f, y0, [-U + 16, U - 7, -V + 7, V - 17], 14, 3.6, p, { sillM: 8.4, windowM: [3.2, 4.4], pitchM: 9, lit: true });
  // The round hot room with its shallow dome, half out of the south front, and the flues.
  const [cx, cz] = f.at(m(-U + 8.6), m(-3.5)), r = 8.4;
  lathe(s, cx, cz, [[m(r), y0 - m(1)], [m(r), y0 + m(11)], [m(r + 0.3), y0 + m(11)], [m(r + 0.3), y0 + m(11.6)], [m(r - 0.7), y0 + m(11.6)], [m(r - 0.7), y0 + m(12.6)], [m(6.4), y0 + m(14.6)], [m(3.6), y0 + m(15.9)], [0, y0 + m(16.4)]], 20, p.brick, f.yaw);
  for (const e of edgesOf(polygon(cx, cz, m(r), 20, f.yaw))) if (e.n[0] * f.u[0] + e.n[1] * f.u[1] < 0.5) opening(s, e, { at: e.length / 2, y: y0 + m(5.6), width: m(1.7), height: m(4), head: "round", glass: illuminated(p.dark, true), frame: p.trav, arcSteps: 4 });
  for (const v of [-13, 7]) { block(-U + 4.5, v, 0, 6, 5, 4.6, p.brick); block(-U + 4.5, v, 4.6, 6.6, 5.6, 0.4, p.roof); block(-U + 5.6, v, 5, 1.4, 1.4, 6.4, p.brick); block(-U + 5.6, v, 11.4, 1.7, 1.7, 0.4, p.trav); }
  // The way in from the street, between the low ranges, up a few steps into the court.
  stepsDown(s, map, f, y0 + m(0.15), THERMAE_DOOR_U, V, "v+", 7, p.trav);
  // The exercise court: sand, a portico along the hall, an athlete in the middle.
  cap(s, rectAt(f, -4, U - 7, V - 14, V - 6), y0 + m(0.22), "#d8c08c", 1);
  ancientColumnRow(s, f.at(m(-3.4), m(V - 14.4)), f.at(m(U - 7.6), m(V - 14.4)), 8, y0 + m(0.15), m(4.4), m(0.3), "corinthian", p.granite, p.marble, f.yaw);
  block((U - 11) / 2, V - 15.6, 4.55, U - 3.4, 2.9, 0.6, p.roof);
  standingStatue(s, { at: f.at(m(8.5), m(V - 10)), y: y0 + m(0.2), yaw: f.yaw + Math.PI / 2, heightM: 2.2, pose: "athlete", body: p.marble, pedestalH: 1, pedestalStone: p.trav });
  return y0 + THERMAE_HELENIANAE_TOP;
}

/** The cistern of the baths: twelve barrel-vaulted chambers in two rows, half sunk, their vault backs showing as low ridges. */
export function drawHelenaCistern(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, bay = (2 * U) / 6;
  retainingPlinth(s, map, outer, y0, p.brick);
  prism(s, outer, y0, y0 + m(6), p.brick, p.coccio);
  for (const e of edgesOf(outer)) {
    band(s, e, y0 + m(5.5), m(0.5), 0.12, p.trav);
    const n = Math.round(e.length / m(bay));
    for (let i = 0; i < n; i++) {
      pilaster(s, e, ((i + 0.5) * e.length) / n, y0, m(5.5), m(1.1), 0.3, p.brick);
      opening(s, e, { at: ((i + 0.5) * e.length) / n + m(1.7), y: y0 + m(3.6), width: m(0.7), height: m(1), head: "square", glass: p.dark, frame: p.trav });
    }
  }
  for (let i = 0; i < 6; i++) ridgeRoof(s, rectAt(f, -U + i * bay + 0.3, -U + (i + 1) * bay - 0.3, -V + 0.4, V - 0.4), y0 + m(6), m(1.3), p.coccio, p.brick);
  // The branch of the aqueduct comes in on two arches' worth of channel at the upper end.
  block(U - 1, 0, 6, 1.6, 3, 2.4, p.brick); block(U - 1, 0, 8.4, 1.9, 3.3, 0.3, p.trav); block(U - 1, 0, 8.45, 1, 1.6, 0.3, p.water);
  return y0 + HELENA_CISTERN_TOP;
}

/** Tomb of the baker M. Vergilius Eurysaces (c. 30 BC): travertine grain measures, upright below and lying above, under the
 *  frieze of bread making; the marble portrait of the baker and Atistia on its east front, freestanding in AD 320. */
export function drawTombEurysaces(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0), U = 4.35, V = 3.4;
  retainingPlinth(s, map, outer, y0, p.tufa);
  prism(s, outer, y0 - m(0.6), y0 + m(0.18), p.rough, p.rough);
  block(0, 0, 0.18, 2 * U, 2 * V, 1.3, p.tufa);
  block(0, 0, 1.4, 2 * U - 0.7, 2 * V - 0.7, 8, p.rough);
  const spots: [number, number][] = [];
  for (const v of [-1, 1]) for (let i = 0; i < 5; i++) spots.push([-U + 0.75 + (i * (2 * U - 1.5)) / 4, v * (V - 0.6)]);
  for (const u of [-1, 1]) for (let i = 1; i < 4; i++) spots.push([u * (U - 0.6), -V + 0.6 + (i * (2 * V - 1.2)) / 4]);
  for (const [u, v] of spots) { const [x, z] = f.at(m(u), m(v)); lathe(s, x, z, [[m(0.55), y0 + m(1.48)], [m(0.55), y0 + m(4.1)]], 12, p.rough); }
  block(0, 0, 4.1, 2 * U + 0.1, 2 * V + 0.1, 0.9, p.trav);
  for (const v of [-1, 1]) block(0, v * (V + 0.07), 4.4, 2 * U - 1, 0.05, 0.3, p.bronze);
  for (const u of [-1, 1]) for (const v of [-1, 1]) block(u * (U - 0.3), v * (V - 0.3), 5, 0.6, 0.6, 3.6, p.rough);
  // Three rows of round mouths on each side: a proud ring and its dark hollow.
  const disc = (e: { u: Point2; n: Point2 }, centre: Point2, h: number, r: number, out: number, color: Material): void => {
    s.face(Array.from({ length: 14 }, (_, i): Point3 => {
      const a = (i * 2 * Math.PI) / 14, k = m(r * Math.cos(a));
      return [centre[0] + e.u[0] * k + e.n[0] * m(out), y0 + m(h + r * Math.sin(a)), centre[1] + e.u[1] * k + e.n[1] * m(out)];
    }), color, 0.94);
  };
  edgesOf(rectAt(f, -U + 0.3, U - 0.3, -V + 0.3, V - 0.3)).forEach((e) => {
    const n = e.length > m(7) ? 5 : 3, east = e.n[0] * f.u[0] + e.n[1] * f.u[1] > 0.9;
    if (east) return;
    for (let row = 0; row < 3; row++) for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) * e.length) / n, c: Point2 = [e.a[0] + e.u[0] * t, e.a[1] + e.u[1] * t], h = 5.6 + row * 1.15;
      disc(e, c, h, 0.52, 0.12, p.trav); disc(e, c, h, 0.38, 0.16, p.dark);
    }
  });
  // East front: the couple in relief over the bread-bin urn and the epitaph.
  block(U - 0.1, 0, 5, 0.5, 4.2, 3.5, p.marble);
  for (const v of [-0.6, 0.6]) standingStatue(s, { at: f.at(m(U + 0.35), m(v)), y: y0 + m(5.2), yaw: f.yaw, heightM: 1.95, pose: v < 0 ? "orator" : "draped", body: p.marble });
  block(U + 0.35, 0, 5, 0.9, 2.6, 0.2, p.trav);
  // The frieze: small groups of bakers at mill, trough, oven and scales, between two mouldings.
  block(0, 0, 8.6, 2 * U, 2 * V, 0.2, p.trav); block(0, 0, 8.8, 2 * U - 0.4, 2 * V - 0.4, 0.8, p.marble);
  for (const v of [-1, 1]) for (let i = 0; i < 12; i++) block(-U + 0.7 + (i * (2 * U - 1.4)) / 11, v * (V - 0.17), 8.86, i % 3 ? 0.2 : 0.5, 0.12, i % 3 ? 0.6 : 0.36, p.rough);
  block(0, 0, 9.6, 2 * U + 0.3, 2 * V + 0.3, 0.3, p.trav);
  pyramid(s, rectAt(f, -U + 0.1, U - 0.1, -V + 0.1, V - 0.1), y0 + m(9.9), y0 + m(10.7), p.rough);
  return y0 + EURYSACES_TOP;
}

/** Domus of Aufidia Cornelia Valentinilla: a compact brick house round a small court, an upper loggia to the street. */
export function drawDomusAufidia(s: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = eastFrame(outer), y0 = landmarkBaseY(map, b), p = romePaints(), block = blocksOn(s, f, y0);
  const U = f.halfU * CITY_UNIT, V = f.halfV * CITY_UNIT, cu = 2.6, cv = 2.4;
  retainingPlinth(s, map, outer, y0, p.brick);
  cap(s, rectAt(f, -cu, cu, -cv, cv), y0 + m(0.15), p.floor, 1);
  const isFront = (e: Edge): boolean => e.n[0] * f.v[0] + e.n[1] * f.v[1] > 0.9;
  for (const [u0, u1, v0, v1, h] of [[-U, U, -V, -cv, 7.6], [-U, U, cv, V, 4.8], [-U, -cu, -cv, cv, 4.8], [cu, U, -cv, cv, 7.2]] as const) {
    const ring = rectAt(f, u0, u1, v0, v1);
    prism(s, ring, y0, y0 + m(h), h > 7 ? p.stucco : p.brick, p.roof);
    if (u1 - u0 > 2 * cu + 1) ridgeRoof(s, ring, y0 + m(h), m(1.4), p.roof, p.stucco);
    for (const e of edgesOf(ring)) {
      band(s, e, y0 + m(h - 0.35), m(0.35), 0.1, p.trav);
      const n = Math.floor(e.length / m(3.4));
      for (let i = 0; i < n; i++) {
        const door = v1 === V && isFront(e) && Math.abs((i + 0.5) / n - 0.5) * e.length < m(2.2);
        if (!door) opening(s, e, { at: ((i + 0.5) * e.length) / n, y: y0 + m(1.7), width: m(1), height: m(1.4), head: "square", glass: illuminated(p.dark, i % 3 === 0), frame: p.trav });
        if (h > 7) opening(s, e, { at: ((i + 0.5) * e.length) / n, y: y0 + m(4.9), width: m(1.2), height: m(1.6), head: "round", glass: illuminated(p.dark, i % 3 === 1), frame: p.trav, arcSteps: 4 });
      }
    }
  }
  // The street door between two pilasters under a small pediment, and the court's fountain.
  const front = edgesOf(rectAt(f, -U, U, -V, V)).find(isFront);
  if (front) {
    opening(s, front, { at: front.length / 2, y: y0, width: m(1.7), height: m(2.9), head: "square", glass: p.wood, frame: p.marble });
    for (const at of [-1.3, 1.3]) pilaster(s, front, front.length / 2 + m(at), y0, m(3.2), m(0.4), 0.14, p.marble);
    band(s, front, y0 + m(3.2), m(0.4), 0.24, p.marble, front.length / 2 - m(1.7), front.length / 2 + m(1.7));
  }
  block(0, 0, 0.15, 1.8, 1.4, 0.5, p.marble); block(0, 0, 0.6, 1.4, 1, 0.08, p.water);
  for (const u of [-1, 1]) for (const v of [-1, 1]) { const [x, z] = f.at(m(u * 2.2), m(v * 2)); ancientColumn(s, x, y0 + m(0.15), z, m(0.2), m(3.6), "tuscan", p.trav, p.marble, f.yaw); }
  stepsDown(s, map, f, y0, 0, V, "v+", 2.6, p.trav);
  return y0 + DOMUS_AUFIDIA_TOP;
}
