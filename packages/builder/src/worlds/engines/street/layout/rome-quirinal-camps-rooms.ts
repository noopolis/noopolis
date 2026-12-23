// Cutaway interiors of the AD 320 camps, markets and gardens of the Quirinal, the Viminal and the Via Lata (pure
// CitySolids): the emptied Praetorian barracks and their stores, the city cohorts, the pig market, the first cohort of
// firemen, the hall of the world map, the summer hall of Sallust and the octagon. Same axes as the exteriors.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { squad } from "./rome-esquiline-b-gardens-rooms.ts";
import { curvedWall, stibadium } from "./rome-esquiline-b-interiors.ts";
import { couch, god, roundTable } from "./rome-esquiline-b-sessorium-rooms.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";
import { wallWithDoors, type Gap } from "./rome-quirinal-baths-rooms.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const EACH = [-1, 1] as const;

/** A barrack block of the Praetorian camp: pairs of rooms back to back, most of them stripped since 312, a few in use
 *  by the caretakers and the masons who break up the walls. */
export function centuriaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, v1 = s.halfV - 2.4, n = Math.round((2 * U) / 4.6), step = (2 * U) / n;
  s.slab(-U + 0.4, U - 0.4, -v1 + 0.3, v1 - 0.3, 0, p.coccio, 0.04);
  for (const e of EACH) {
    wallWithDoors(s, "u", e * v1, -U + 0.3, U - 0.3, Array.from({ length: n }, (_, i): Gap => [-U + (i + 0.5) * step, 1.2]), 0.6, 3.2, p.brick);
    wallWithDoors(s, "v", e * (U - 0.3), -v1, v1, [], 0.6, 3.2, p.brick);
  }
  s.wall(-U + 0.3, 0, U - 0.3, 0, 0.5, 3.2, p.brick);
  for (let i = 1; i < n; i++) for (const e of EACH) s.wall(-U + i * step, e * 0.3, -U + i * step, e * (v1 - 0.3), 0.4, 3.2, p.brick);
  for (let i = 0; i < n; i++) for (const e of EACH) {
    const u = -U + (i + 0.5) * step, k = (i * 5 + (e > 0 ? 2 : 0)) % 7;
    if (k === 0) { s.bunk(u - 1.2, e * 1.8, Math.PI / 2); s.bunk(u + 1.2, e * 1.8, Math.PI / 2); s.brazier(u + 1.2, e * (v1 - 1.2), 1.1); }
    else if (k === 1) { s.stack(u - 1, e * 1.6, 1.4, 1.2, 1.2, p.brick, 6); s.box(u + 1, e * 2.6, 0, 1.2, 0.7, 0.4, p.lime); }
    else if (k === 2) { s.rack(u, e * 0.9, 3); s.box(u + 0.8, e * 2.4, 0, 1.2, 0.6, 0.6, p.wood); }
    else if (k === 3) { s.box(u - 1.2, e * 2, 0, 0.9, 2, 0.4, p.wood); s.box(u - 1.2, e * 2, 0.4, 0.8, 1.9, 0.1, p.straw); }
    else if (k === 5) { s.box(u, e * 1.4, 0, 1.5, 0.9, 0.76, p.wood); s.bench(u, e * 2.4, 1.4, 0.4); s.brazier(u - 1.6, e * 1, 1.1); }
    else { s.box(u - 1.3, e * 1.2, 0, 0.8, 0.7, 0.3, p.tufa); s.box(u + 1.1, e * 3, 0, 0.5, 0.5, 0.22, p.tufa); }
  }
  s.statue(-U + 2.3, v1 - 1.4, { heightM: 1.2, pose: "armed", attribute: "spear-shield", headgear: "helmet", body: p.marble, pedestalH: 0.6, pedestalStone: p.trav, yawDeg: -90 }); s.label("Mars, left behind by the Praetorians", -U + 2.3, v1 - 1.4, 2.6);
  s.label("Rooms emptied after the Milvian Bridge", 0, 2, 3); s.label("Masons store bricks from the camp wall", 12, -2, 3);
  return s.faces();
}

/** The stores of the camp: grain bins, oil jars, a scale and old shields along one long hall. */
export function campStoresFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, v1 = s.halfV - 1.6;
  s.slab(-U + 0.4, U - 0.4, -v1 + 0.3, v1 - 0.3, 0, p.trav, 0.04);
  for (const e of EACH) { wallWithDoors(s, "u", e * v1, -U + 0.3, U - 0.3, e > 0 ? [[-12, 2.6], [2, 2.6], [16, 2.6]] : [[-12, 2.6], [16, 2.6]], 0.7, 3.6, p.brick); wallWithDoors(s, "v", e * (U - 0.3), -v1, v1, [], 0.7, 3.6, p.brick); }
  for (const u of ROW(8, -U + 4, U - 4)) for (const v of [-2, 2]) s.box(u, v, 0, 0.8, 0.8, 3.4, p.brick);
  for (const u of [-19, -8, -5, 7, 10, 20]) { s.box(u, -v1 + 1.6, 0, 2.4, 1.9, 1.1, p.wood); s.box(u, -v1 + 1.6, 1.1, 2.1, 1.6, 0.14, p.straw); }
  for (const u of ROW(9, -8, 12)) if (Math.abs(u - 2) > 2) { s.jar(u, v1 - 1, 0.36, 1.2); s.jar(u, v1 - 1.9, 0.36, 1.2); }
  s.box(-17, v1 - 1.6, 0, 2, 0.9, 0.78, p.wood); s.box(-17, v1 - 1.6, 0.78, 0.1, 0.1, 0.9, p.bronze); s.box(-17, v1 - 1.6, 1.6, 1.4, 0.06, 0.06, p.bronze); s.label("Scale of the quartermaster", -17, v1 - 1.6, 2.6);
  s.rack(20, v1 - 0.9, 4); for (const k of ROW(4, 18.6, 21.4)) s.box(k, v1 - 1.4, 0, 0.7, 0.14, 1.1, p.cloth); s.label("Shields without owners", 20, v1 - 1.4, 2.8);
  for (const u of [-14, 0, 14]) s.brazier(u, 0, 1.4);
  s.label("Grain bins of the camp", -6.5, -v1 + 2, 2.4);
  return s.faces();
}

type Front = "u+" | "u-" | "v+" | "v-";
/** The rooms along one side of the yard: how many there are and how wide each is. */
const roomsAlong = (court: number): { n: number; pitch: number } => { const n = Math.max(2, Math.round((2 * court) / 6.6)); return { n, pitch: (2 * court) / n }; };
/** The middle of every room along one side of the yard. */
const middles = (court: number): number[] => { const { n, pitch } = roomsAlong(court); return Array.from({ length: n }, (_, i) => -court + (i + 0.5) * pitch); };
/** The rooms of a barracks round its yard, eight men to a room, with the special rooms of the front range. */
function barracksPlan(s: Scene, d: number, front: Front, yard: boolean): { cu: number; cv: number } {
  const { p } = s, U = s.halfU, V = s.halfV, cu = U - d, cv = V - d;
  if (yard) s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.trav, 0.04);
  else for (const e of EACH) { s.slab(-U + 0.4, U - 0.4, Math.min(e * cv, e * (V - 0.4)), Math.max(e * cv, e * (V - 0.4)), 0, p.trav, 0.04); s.slab(Math.min(e * cu, e * (U - 0.4)), Math.max(e * cu, e * (U - 0.4)), -cv, cv, 0, p.trav, 0.04); }
  for (const side of ["u+", "u-", "v+", "v-"] as const) {
    const alongU = side[0] === "v", e = side[1] === "+" ? 1 : -1, half = alongU ? U : V, court = alongU ? cu : cv, wall = e * ((alongU ? V : U) - 0.4), inner = e * (alongU ? cv : cu), axis = alongU ? "u" : "v", cross = alongU ? "v" : "u";
    const gate = side === front, { n, pitch } = roomsAlong(court);
    wallWithDoors(s, axis, wall, -half + 0.4, half - 0.4, gate ? [[0, 5]] : [], 0.8, 3.7, p.brick);
    const doors: Gap[] = Array.from({ length: n }, (_, i): Gap => [-court + (i + 0.5) * pitch, 1.6]).filter(([at]) => !gate || Math.abs(at) > 4);
    if (gate) doors.push([0, 5]);
    wallWithDoors(s, axis, inner, -court, court, doors, 0.5, 3.5, p.brick);
    for (let i = 0; i <= n; i++) { const at = -court + i * pitch; if (!gate || Math.abs(at) > 3.4) wallWithDoors(s, cross, at, Math.min(wall, inner), Math.max(wall, inner), [], 0.5, 3.5, p.brick); }
    if (gate) for (const k of EACH) wallWithDoors(s, cross, k * 2.8, Math.min(wall, inner), Math.max(wall, inner), [], 0.7, 3.6, p.brick);
    if (alongU) for (let i = 0; i < n; i++) { const u = -court + (i + 0.5) * pitch; if (gate && Math.abs(u) < pitch * 1.1) continue; squad(s, u, wall - e * 2.6, 0); s.brazier(u + 1.4, inner + e * 1.4, 1.2); }
  }
  return { cu, cv };
}

/** Castra Urbana: sleeping rooms, the armoury, the lock-up of the city prefect and the drill yard. */
export function castraUrbanaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, { cu, cv } = barracksPlan(s, 9, "u+", false);
  for (const v of middles(cv)) { s.rack(-U + 1.4, v, 4, Math.PI / 2); s.box(-U + 4, v, 0, 1.4, 0.9, 0.8, p.wood); s.box(-U + 6.6, v, 0, 0.7, 0.16, 1.1, p.cloth); }
  s.label("Armoury of the city cohorts", -U + 4, 0, 3);
  for (const v of [-8, -14]) { for (const k of ROW(7, -1.8, 1.8)) s.box(U - 6.4, v + k, 0, 0.08, 0.08, 2.4, p.iron); s.box(U - 2, v, 0, 1, 2.6, 0.3, p.straw); }
  s.label("Lock-up of the city prefect", U - 4, -11, 3); s.box(U - 4, 8, 0, 2.2, 1, 0.76, p.wood); s.bench(U - 4, 9.4, 2, 0.4); s.rack(U - 1.4, 12.8, 4, Math.PI / 2); s.label("Duty office", U - 4, 8, 2.2);
  for (const u of ROW(5, -cu + 6, cu - 8)) for (const v of [-6, 6]) { s.box(u, v, 0, 0.24, 0.24, 1.9, p.wood); s.box(u, v, 1.2, 0.9, 0.12, 0.12, p.wood); }
  s.statue(-cu + 6, 0, { heightM: 2.4, pose: "armed", attribute: "sceptre", headgear: "diadem", body: p.gilt, pedestalH: 1.6, pedestalStone: p.marble }); s.label("Constantine in the shrine of the standards", -cu + 6, 0, 5); s.altar(-cu + 9, 0);
  s.label("Sleeping rooms", 0, cv + 5, 3); s.label("Drill posts", 0, 6, 2.6);
  return s.faces();
}

/** Statio of the first cohort: pumps, hooks, buckets, vinegar mats, sleeping rooms, stables and the tribune's office. */
export function castraVigilumIFixtures(frame: PlaceFrame, west = true): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, { cu, cv } = barracksPlan(s, 10, west ? "v+" : "v-", true), sign = west ? 1 : -1;
  for (const v of middles(cv).map((mid) => mid - 0.9)) {
    s.box(-U + 3.6, v, 0.4, 2.4, 1.1, 0.8, p.wood); for (const k of [-0.4, 0.4]) s.box(-U + 3.6 + k, v, 1.2, 0.4, 0.4, 0.8, p.bronze); s.box(-U + 3.6, v, 2, 2.6, 0.1, 0.1, p.wood); s.rack(-U + 1.4, v + 2, 2.8, Math.PI / 2); s.jar(-U + 7, v + 1.6, 0.24, 0.5); s.jar(-U + 7.6, v + 1.6, 0.24, 0.5);
    s.box(U - 4, v, 0, 0.14, 3, 1.4, p.wood); s.box(U - 2, v + 1.6, 0, 1, 2, 0.7, p.straw); s.box(U - 6.6, v + 1.4, 0, 0.8, 1.6, 0.6, p.trav);
  }
  s.label("Pumps, hooks and buckets", -U + 4, 0, 3); s.label("Mules of the water carts", U - 4, 0, 2.8);
  for (const u of [-26, 26]) s.pool(u - 7, u + 7, -3.5, 3.5, p.marble, p.water, 0.8);
  s.statue(0, -sign * (cv - 6), { heightM: 2.4, pose: "armed", attribute: "sceptre", headgear: "diadem", body: p.gilt, pedestalH: 1.8, pedestalStone: p.marble, yawDeg: sign * 90 }); s.label("Shrine of the emperor", 0, -sign * (cv - 6), 5); s.altar(0, -sign * (cv - 10));
  god(s, "Vulcan", -7, -sign * (cv - 4), 2.1, sign * 90, { pose: "standing", attribute: "sceptre" }); god(s, "The Spirit of the cohort", 7, -sign * (cv - 4), 2.1, sign * 90, { pose: "draped", attribute: "cornucopia-rudder" });
  for (const e of EACH) { s.stack(e * 14, 6, 3, 1.4, 1.2, "#a98f5e", 6); s.brazier(e * 8, 0, 2); }
  s.label("Vinegar mats against fire", 14, 6, 2.4); s.label("Sleeping rooms", -20, -sign * (cv + 5), 3); s.label("Guard room by the gate", 9, sign * (cv + 5), 3);
  return s.faces();
}

/** Forum Suarium: butchers' shops behind the columns, the scale of the market master, pens in the open square. */
export function forumSuariumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, d = 7.5, cu = U - d, cv = V - d;
  for (const e of EACH) {
    s.slab(-U + 0.4, U - 0.4, Math.min(e * cv, e * (V - 0.4)), Math.max(e * cv, e * (V - 0.4)), 0, p.trav, 0.05); s.slab(Math.min(e * cu, e * (U - 0.4)), Math.max(e * cu, e * (U - 0.4)), -cv, cv, 0, p.trav, 0.05);
    wallWithDoors(s, "u", e * (V - 0.5), -U + 0.5, U - 0.5, [], 0.8, 3.7, p.tufa); wallWithDoors(s, "v", e * (U - 0.5), -V + 0.5, V - 0.5, [[0, 5]], 0.8, 3.7, p.tufa);
    for (const u of ROW(16, -cu, cu)) s.column(u, e * (cv + 0.5), 0.05, 0.28, 3.6, "tuscan", p.trav, p.trav);
    ROW(9, -cu + 3, cu - 3).forEach((u, i) => {
      s.wall(u + 3.2, e * (V - 0.8), u + 3.2, e * (V - 4), 0.3, 3, p.tufa);
      s.box(u, e * (V - 3.8), 0, 2.8, 0.8, 0.9, p.wood); s.box(u, e * (V - 1.2), 2, 2.6, 0.1, 0.1, p.iron);
      for (const k of ROW(3, -0.9, 0.9)) s.box(u + k, e * (V - 1.4), 0.9, 0.4, 0.34, 1.1, "#c97f74");
      s.box(u + 0.4, e * (V - 3.8), 0.9, 0.8, 0.5, 0.24, i % 2 ? "#c97f74" : "#d8a493"); s.box(u - 0.9, e * (V - 3.8), 0.9, 0.5, 0.06, 0.3, p.iron); if (i % 3 === 1) s.brazier(u + 2.2, e * (V - 5.6), 1.4);
    });
  }
  for (const u of [-cu * 0.62, -cu * 0.2, cu * 0.2, cu * 0.62]) for (const e of EACH) {
    const w = cu * 0.34, h = cv * 0.6, at = e * cv * 0.48;
    for (const k of EACH) for (const y of [0.5, 1]) { s.box(u, at + (k * h) / 2, y, w, 0.1, 0.12, p.wood); s.box(u + (k * w) / 2, at, y, 0.1, h, 0.12, p.wood); }
    for (const [du, dv] of [[-0.24, 0.1], [0.05, -0.12], [0.28, 0.06]] as const) { s.box(u + du * w, at + dv * h, 0.28, 1.1, 0.44, 0.46, "#c99a86"); s.box(u + du * w + 0.66, at + dv * h, 0.4, 0.34, 0.3, 0.3, "#b98672"); }
  }
  s.box(U - 4, 6, 0, 2, 1.4, 0.8, p.wood); s.box(U - 4, 6, 0.8, 0.12, 0.12, 1.4, p.bronze); s.box(U - 4, 6, 2.1, 0.08, 2, 0.08, p.bronze); s.label("Scale of the market master", U - 4, 6, 3);
  god(s, "Hercules with the boar", 0, 0, 2.2, 0, { pose: "athlete" }, p.bronze); s.label("Butchers of the free pork ration", 0, V - 2, 3); s.label("Pig pens", -cu * 0.4, -cv * 0.5, 2);
  return s.faces();
}

/** Porticus Vipsania: the world map of Agrippa on the back wall, scribes, book stalls and strollers' benches. */
export function porticusVipsaniaFixtures(frame: PlaceFrame, west = true): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, e = west ? 1 : -1, sea = "#567f8c", land = "#a9b384";
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.trav, 0.04);
  for (const v of [V - 1.2, V - 15]) for (const u of ROW(37, -U + 1.2, U - 1.2)) s.column(u, e * v, 0.04, 0.42, 4.2, "corinthian", p.marble, p.marble);
  for (const u of ROW(18, -U + 5, U - 5)) s.box(u, e * (V - 8), 0.04, 0.9, 0.9, 4, p.trav);
  s.slab(-U + 3, U - 3, Math.min(e * (V - 26.4), e * (V - 17.6)), Math.max(e * (V - 26.4), e * (V - 17.6)), 0.04, "#6f8f57", 0.04); s.pool(-U + 6, U - 6, e * (V - 22.8), e * (V - 21.2), p.marble, p.water, 0.3);
  wallWithDoors(s, "u", -e * (V - 0.6), -U + 0.4, U - 0.4, [], 1, 4.4, p.brick);
  for (const u of ROW(37, -U + 1.2, U - 1.2)) s.column(u, -e * (V - 9), 0.04, 0.32, 4, "tuscan", p.trav, p.marble);
  // The map: a band of sea, the lands on both shores, rivers, city points in gilt, red province lines.
  s.box(0, -e * (V - 1.16), 0.9, 2 * U - 20, 0.1, 2.9, sea);
  ROW(24, -U + 13, U - 13).forEach((u, i) => {
    s.box(u, -e * (V - 1.24), 2.5 - (i % 3) * 0.16, 6, 0.1, 1.2, i % 4 ? land : "#c4b07a"); s.box(u + 1, -e * (V - 1.24), 0.95, 6, 0.1, 0.7 + (i % 5) * 0.12, i % 3 ? "#d2b878" : land);
    s.box(u, -e * (V - 1.32), 2.6, 0.1, 0.08, 1, sea); s.box(u + 2, -e * (V - 1.34), 2.9, 0.18, 0.08, 0.18, p.gilt); s.box(u - 1.6, -e * (V - 1.34), 1.3, 0.18, 0.08, 0.18, p.gilt); s.box(u + 3, -e * (V - 1.32), 0.95, 0.06, 0.08, 2.7, p.cloth);
  });
  s.label("Map of the world by Agrippa", 0, -e * (V - 1.4), 4.8); s.label("Rome", 3.6, -e * (V - 1.6), 3.4); s.label("Pillars of Hercules", -U + 14, -e * (V - 1.6), 3.4); s.label("Alexandria and the Nile", 42, -e * (V - 1.6), 3.4);
  for (const u of ROW(10, -U + 14, U - 14)) { s.bench(u, -e * (V - 6), 3.6, 0.6); s.brazier(u + 3.4, -e * (V - 7), 1.8); }
  for (const u of ROW(9, -U + 10, U - 10)) { s.box(u, e * (V - 5), 0, 2.8, 1, 0.8, p.wood); s.rack(u, e * (V - 7), 3); for (const k of [-0.8, 0, 0.8]) s.box(u + k, e * (V - 5), 0.8, 0.5, 0.3, 0.16, p.lime); s.bench(u + 5.6, e * (V - 11), 3, 0.6); }
  s.label("Booksellers and copyists", 0, e * (V - 5), 2.6);
  god(s, "Neptune", U - 4.6, e * (V - 22), 2.3, 180, { pose: "armed", attribute: "trident" }); god(s, "Oceanus", -U + 4.6, e * (V - 22), 2.3, 0, { pose: "draped", attribute: "globe" });
  return s.faces();
}

/** Porticus Miliariensis: the covered walk with painted garden panels, benches and the mile stone at each end. */
export function porticusMiliariensisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV;
  s.slab(-U + 0.4, U - 0.4, -V + 0.3, V - 0.3, 0, p.floor, 0.04);
  for (const v of EACH) for (const u of ROW(47, -U + 1, U - 1)) s.column(u, v * (V - 0.9), 0.04, 0.28, 3.9, "corinthian", p.giallo, p.marble);
  ROW(12, -U + 9, U - 9).forEach((u, i) => { s.box(u, 0, 0.04, 5, 0.5, 3.6, p.stucco); for (const v of EACH) { s.box(u, v * 0.29, 0.9, 4.2, 0.06, 2.2, i % 2 ? "#7fa3ad" : "#4f7340"); s.box(u, v * 0.33, 0.9, 4.2, 0.06, 0.6, "#5d7f4d"); s.bench(u, v * 1, 3, 0.45); } s.brazier(u + 5.4, 0, 1.4); });
  for (const e of EACH) { s.stub(e * (U - 4), 0, 0.04, 0.34, 2.2, p.trav); s.label(e > 0 ? "Turn here: five hundred paces" : "One thousand paces there and back", e * (U - 4), 0, 3.2); }
  return s.faces();
}

/** The summer hall of Sallust: marble floor, water down the steps of the fountain hall, dining couches, garden porch. */
export function hortiSallustianiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, r = 11.2, c = -2;
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.trav, 0.04);
  s.disc(c, 0, r - 0.6, 0.06, p.marble, 28); s.disc(c, 0, 8, 0.08, p.porphyry, 28); s.disc(c, 0, 7.3, 0.1, p.giallo, 28); s.disc(c, 0, 3, 0.12, p.marble, 20);
  curvedWall(s, c, 0, r - 0.4, 24, 156, 12, 1, 4.2, p.brick); curvedWall(s, c, 0, r - 0.4, 204, 336, 12, 1, 4.2, p.brick);
  for (const [name, deg, pose, attribute, headgear] of [["Venus", 48, "draped", "none", "diadem"], ["Hercules", 90, "athlete", "none", "none"], ["Apollo", 132, "draped", "lyre", "none"], ["Diana", 228, "draped", "bow", "none"], ["Dionysus", 270, "athlete", "patera", "none"], ["Minerva", 312, "armed", "spear-shield", "helmet"]] as const) { const a = (deg * Math.PI) / 180; god(s, name, c + (r - 2) * Math.cos(a), (r - 2) * Math.sin(a), 2.1, deg + 180, { pose, attribute, headgear }); }
  // The fountain hall to the west: water over steps between two banks of couches.
  for (const v of EACH) s.wall(-U + 0.6, v * 7, c - r + 1, v * 7, 1, 4, p.brick); s.wall(-U + 0.6, -7, -U + 0.6, 7, 1, 4, p.brick);
  for (const k of [0, 1, 2, 3, 4]) { s.box(-U + 2 + k * 0.8, 0, 0.04, 0.8, 4, 1.8 - k * 0.34, p.marble); s.box(-U + 2 + k * 0.8, 0, 1.84 - k * 0.34, 0.8, 3.2, 0.06, p.water); }
  s.pool(-U + 6, c - r + 0.6, -2.4, 2.4, p.marble, p.water, 0.4); for (const v of EACH) couch(s, -U + 7.4, v * 4.8);
  s.label("Fountain hall: water down marble steps", -U + 4, 0, 3);
  stibadium(s, c + 3, 0, 2.6, 0); s.label("Dining couch under the dome", c + 3, 0, 2.4);
  // East: the hall to the porch, the garden steps, statues found in the gardens.
  for (const v of EACH) { wallWithDoors(s, "u", v * 8, c + r - 1.6, U - 6, [[13, 2.4]], 0.9, 4, p.stucco); couch(s, 13, v * 5.6); couch(s, 16, v * 5.6); roundTable(s, 14.5, v * 3.8); }
  wallWithDoors(s, "v", U - 6, -8, 8, [[0, 5]], 0.9, 4, p.stucco); for (const v of ROW(9, -V + 5, V - 5)) s.column(U - 1.2, v, 0.04, 0.34, 4, "corinthian", p.giallo, p.marble);
  god(s, "The dying Gaul", U - 3.6, -10, 1.3, 180, { pose: "athlete" }); god(s, "Crouching Amazon", U - 3.6, 10, 1.5, 180, { pose: "armed", attribute: "shield" });
  // Service rooms of the tall wing and the kitchen.
  wallWithDoors(s, "u", -V + 0.6, -U + 2, U - 8, [], 0.9, 4, p.brick); wallWithDoors(s, "u", -r - 0.8, -U + 2, U - 8, [[-14, 1.8], [-2, 1.8], [10, 1.8]], 0.8, 3.8, p.brick); for (const u of [-U + 2, -8, 4, U - 8]) s.wall(u, -V + 0.6, u, -r - 0.8, 0.7, 3.8, p.brick);
  s.box(-14, -V + 2, 0, 4, 1, 0.9, p.brick); s.box(-13, -V + 2, 0.9, 0.7, 0.5, 0.14, p.flame); s.rack(-18, -V + 1.6, 3); s.label("Kitchen", -14, -V + 3, 2.4); s.bunk(-4, -V + 2); s.bunk(0, -V + 2); s.stack(8, -V + 2.4, 2.6, 1.4, 1.2, p.wood, 4); s.jar(12, -V + 2, 0.34, 1.1); s.jar(13, -V + 2, 0.34, 1.1);
  wallWithDoors(s, "u", V - 0.6, -U + 8, U - 14, [], 0.8, 3.6, p.brick); wallWithDoors(s, "u", r + 0.8, -U + 8, U - 14, [[-10, 1.8], [4, 1.8]], 0.7, 3.6, p.brick); for (const u of [-U + 8, -4, U - 14]) s.wall(u, r + 0.8, u, V - 0.6, 0.7, 3.6, p.brick);
  s.rack(-10, V - 1.6, 4); s.jar(-14, V - 1.8, 0.3, 0.8); s.box(4, V - 2.4, 0, 1.8, 0.8, 0.76, p.wood); s.bench(4, V - 3.6, 1.6, 0.4); s.label("Gardeners' room", -10, V - 2.4, 2.4); s.label("Office of the steward", 4, V - 2.4, 2.2);
  for (const deg of [70, 110, 250, 290]) { const a = (deg * Math.PI) / 180; s.brazier(c + (r - 3) * Math.cos(a), (r - 3) * Math.sin(a), 1.8); }
  return s.faces();
}

/** The curved terrace of Lucullus: benches and statues of the Muses along the colonnade, a table of late cherries. */
export function hortiLucullaniFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, ring = frame.rings[0] ?? [];
  // Which side the curve opens to follows from its ends, the widest points of the plan.
  const probe = s.at(U - 1, V - 1), far = s.at(U - 1, -V + 1), near = (q: readonly [number, number]): number => Math.min(...ring.map(([x, z]) => Math.hypot(x - q[0], z - q[1]))), open = near(probe) < near(far) ? 1 : -1, cv = open * V, r0 = 50.4, r1 = 58.6;
  const at = (r: number, deg: number): [number, number] => [r * Math.cos((deg * Math.PI) / 180), cv - open * r * Math.sin((deg * Math.PI) / 180)];
  for (let i = 0; i < 34; i++) {
    const a0 = 1.6 + i * 5.2, a1 = a0 + 5.2, mid = (a0 + a1) / 2, [u0, v0] = at(r1 - 0.6, a0), [u1, v1] = at(r1 - 0.6, a1), [cu, cw] = at(r0 + 0.8, a0), [m0, n0] = at((r0 + r1) / 2, a0), [m1, n1] = at((r0 + r1) / 2, a1), turn = Math.atan2(v1 - v0, u1 - u0);
    s.wall(m0, n0, m1, n1, r1 - r0 - 0.4, 0.05, p.floor); s.wall(u0, v0, u1, v1, 0.8, 3.8, p.stucco); s.column(cu, cw, 0.05, 0.34, 4, "corinthian", p.marble, p.trav);
    const [bu, bv] = at(r1 - 1.6, mid); if (i % 3 === 0) s.bench(bu, bv, 3, 0.5, 0.46, turn); if (i % 3 === 1) s.brazier(bu, bv, 1.6);
  }
  ["Clio", "Thalia", "Terpsichore", "Urania", "Calliope", "Erato", "Euterpe", "Melpomene", "Polyhymnia"].forEach((name, i) => { const deg = 17.2 + i * 18.2, [u, v] = at(r1 - 2, deg), [tu, tv] = at(r0, deg); god(s, name, u, v, 2, (Math.atan2(tv - v, tu - u) * 180) / Math.PI, { pose: "draped", attribute: (["scroll", "none", "lyre", "globe", "scroll", "lyre", "none", "none", "sceptre"] as const)[i]! }); });
  const [tu, tv] = at(r1 - 3.4, 98); s.box(tu, tv, 0, 1.6, 1, 0.78, p.giallo); for (const k of [-0.4, 0, 0.4]) s.box(tu + k, tv, 0.78, 0.3, 0.3, 0.14, "#8f2b2b"); s.label("Cherries, which Lucullus brought from Pontus", tu, tv, 1.8);
  return s.faces();
}

/** The octagon of the Acilii: a mosaic floor, a round table and couches in four niches, garden tools by the door. */
export function octagonPinciusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, r = Math.min(s.halfU, s.halfV) - 2.4, k = r * Math.cos(Math.PI / 8);
  s.disc(0, 0, r + 1.8, 0.02, p.trav, 24); s.disc(0, 0, k - 0.4, 0.05, p.floor, 24); s.disc(0, 0, k * 0.5, 0.07, p.giallo, 20);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, half = r * Math.sin(Math.PI / 8), n = [Math.cos(a), Math.sin(a)] as const, side = (t: number): [number, number] => [n[0] * (k - 0.4) - n[1] * t, n[1] * (k - 0.4) + n[0] * t], gap = i % 2 === 0 ? 1.4 : 0;
    for (const e of EACH) { const [u0, v0] = side(e * gap), [u1, v1] = side(e * half); s.wall(u0, v0, u1, v1, 0.9, 3.8, p.brick); }
    if (i % 2) { couch(s, n[0] * (k - 2), n[1] * (k - 2), a + Math.PI / 2); s.brazier(n[0] * (k - 2) - n[1] * 2.4, n[1] * (k - 2) + n[0] * 2.4, 1.3); }
  }
  roundTable(s, 0, 0, 1); god(s, "Silvanus of the gardens", -2.8, 0, 1.5, 0, { pose: "standing", attribute: "cornucopia-rudder" }, p.wood); god(s, "Bust of Acilius Glabrio", 2.8, 2, 1.4, 180, { pose: "orator", attribute: "scroll" });
  s.label("Summer house over the vineyards", 0, 0, 2.6);
  return s.faces();
}
