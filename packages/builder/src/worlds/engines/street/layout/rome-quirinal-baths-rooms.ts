// Cutaway interiors of the AD 320 baths and waterworks of the Quirinal and the Viminal (pure CitySolids): the great
// block of Diocletian with its cold hall, pool, hot hall and exercise courts, a library, a round corner hall, the baths of
// Constantine, Novatus and Naeratius, and the settling tanks at the Colline Gate. Same axes as the exteriors.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { curvedWall } from "./rome-esquiline-b-interiors.ts";
import { couch, god } from "./rome-esquiline-b-sessorium-rooms.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const EACH = [-1, 1] as const;
const SAND = "#d8c08c";
type Paint = Scene["p"]["marble"];
export type Gap = readonly [at: number, wide: number];

/** A wall along u (or along v) from a to b with door gaps cut out of it. */
export function wallWithDoors(s: Scene, along: "u" | "v", at: number, a: number, b: number, doors: readonly Gap[], thick: number, high: number, color: Paint): void {
  const put = (from: number, to: number): void => { if (to - from > 0.1) { if (along === "u") s.wall(from, at, to, at, thick, high, color); else s.wall(at, from, at, to, thick, high, color); } };
  let from = a;
  for (const [mid, wide] of [...doors].sort((x, y) => x[0] - y[0])) { put(from, mid - wide / 2); from = mid + wide / 2; }
  put(from, b);
}

/** A round tub for many bathers, three steps deep. */
function labrum(s: Scene, u: number, v: number, r: number, color: Paint): void {
  s.box(u, v, 0, r * 0.5, r * 0.5, 0.9, color); s.disc(u, v, r, 0.92, color, 20); s.disc(u, v, r * 0.86, 0.96, s.p.water, 20);
}

/** Changing room furniture along a wall: clothes shelves, benches and a lamp at every second bay. */
function changing(s: Scene, v: number, out: 1 | -1, from: number, to: number): void {
  for (const [i, u] of ROW(Math.max(2, Math.round((to - from) / 6)), from + 2, to - 2).entries()) { s.rack(u, v, 3.4); s.bench(u, v + out * 2.6, 3.4, 0.6); if (i % 2) s.brazier(u + 2.6, v + out * 1.6, 1.4); }
}

/** Thermae Diocletiani: the cold hall under three vaults with its eight great columns and four pools, the swimming pool,
 *  the warm hall, the hot hall with three apses, an exercise court on each side and the changing rooms. */
export function thermaeDiocletianiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, d = 1.6;
  s.slab(-U + 1, U - 1, -V + 1, V - 9, 0, p.floor, 0.04);
  s.slab(-45, 45, -14, 14, 0.04, p.marble, 0.03);
  for (const u of ROW(9, -40, 40)) for (const v of ROW(3, -8, 8)) s.slab(u - 2.4, u + 2.4, v - 2, v + 2, 0.07, (Math.round(u / 10) + Math.round(v / 8)) % 2 ? p.porphyry : p.giallo, 0.03);
  // Walls of the middle block, with the doors in line from the pool to the hot hall.
  wallWithDoors(s, "u", -14, -45, 45, [[-30, 5], [0, 7], [30, 5]], d, 4, p.stucco);
  wallWithDoors(s, "u", 14, -45, 45, [[-30, 5], [0, 6], [30, 5]], d, 4, p.stucco);
  for (const e of EACH) {
    wallWithDoors(s, "v", e * 46, -V + 1, V - 14, [[-27, 5], [0, 8], [32, 4]], d, 4, p.stucco);
    wallWithDoors(s, "v", e * 60, -40, 26, [[-20, 4], [0, 9], [14, 4]], 1.2, 4, p.stucco);
    wallWithDoors(s, "v", e * (U - 11), -40, 26, [[-26, 4], [-7, 9], [12, 4]], 1.2, 4, p.stucco);
    wallWithDoors(s, "v", e * (U - 1), -V + 1, V - 14, [[0, 5]], d, 4, p.stucco);
    const lo = Math.min(e * 46, e * (U - 1)), hi = Math.max(e * 46, e * (U - 1));
    wallWithDoors(s, "u", -V + 1, lo, hi, [[e * 84, 5]], d, 4, p.stucco);
    wallWithDoors(s, "u", -40, lo, hi, [[e * 53, 4], [e * 84, 8], [e * 116, 4]], 1.2, 4, p.stucco);
    wallWithDoors(s, "u", 26, Math.min(e * 60, e * (U - 1)), Math.max(e * 60, e * (U - 1)), [[e * 70, 4], [e * 90, 8]], 1.2, 4, p.stucco);
    wallWithDoors(s, "u", V - 14, Math.min(e * 60, e * (U - 1)), Math.max(e * 60, e * (U - 1)), [], d, 4, p.stucco);
    // Cold hall: four grey granite columns a side, a plunge pool in each corner bay.
    for (const v of EACH) { for (const u of [15, 43]) s.column(e * u, v * 11.4, 0.05, 0.8, 4.6, "corinthian", p.granite, p.marble); s.pool(e * 24, e * 36, v * 8.6, v * 13, p.marble, p.water, 0.9); }
    labrum(s, e * 30, 0, 2.6, e > 0 ? p.porphyry : p.giallo);
    // Exercise court: sand, a portico, wrestlers' posts, weights, a ball court line and athletes in marble.
    s.slab(Math.min(e * 65, e * (U - 16)), Math.max(e * 65, e * (U - 16)), -35, 21, 0.04, SAND, 0.03);
    for (const u of ROW(11, 65, U - 16)) for (const v of [-35, 21]) s.column(e * u, v, 0.04, 0.36, 4, "corinthian", p.giallo, p.marble);
    for (const v of ROW(6, -30, 16)) { s.box(e * 72, v, 0, 0.3, 0.3, 1.8, p.wood); s.box(e * 72, v, 1.3, 1, 0.14, 0.14, p.wood); s.box(e * 78, v, 0, 0.6, 0.3, 0.22, p.iron); s.box(e * 79, v + 0.5, 0, 0.6, 0.3, 0.22, p.iron); s.bench(e * (U - 13.6), v, 3, 0.5, 0.46, Math.PI / 2); s.brazier(e * 62, v + 2.6, 1.6); }
    // Changing rooms to the pool side, oil and massage rooms to the garden side.
    changing(s, -V + 2.4, 1, e > 0 ? 50 : -78, e > 0 ? 78 : -50); changing(s, -V + 2.4, 1, e > 0 ? 90 : -U + 3, e > 0 ? U - 3 : -90);
    for (const u of ROW(7, 66, U - 8)) { s.box(e * u, 33, 0, 2.1, 0.9, 0.74, p.marble); s.box(e * u, 33, 0.74, 2, 0.8, 0.08, p.cloth); s.jar(e * u + 1.8, 36, 0.32, 1); s.jar(e * u + 2.5, 36, 0.28, 0.9); s.rack(e * u, V - 15.6, 3); }
    for (const [name, v, pose, attribute] of e > 0 ? [["Hercules at rest", -7, "athlete", "none"], ["Discus thrower", 9, "athlete", "none"]] as const : [["Apollo", -7, "standing", "lyre"], ["Mercury with his purse", 9, "standing", "patera"]] as const) god(s, name, e * 91, v, 2.6, e > 0 ? 180 : 0, { pose, attribute });
    // The rooms beside the hot hall: graded heat, tubs along the sunny wall, hypocaust pillars at the open edge.
    wallWithDoors(s, "u", 38, Math.min(e * 18, e * 60), Math.max(e * 18, e * 60), [[e * 28, 4], [e * 50, 4]], 1.2, 4, p.stucco);
    wallWithDoors(s, "u", V - 8.6, Math.min(e * 18, e * 60), Math.max(e * 18, e * 60), [], d, 4, p.stucco);
    for (const at of [32, 46]) wallWithDoors(s, "v", e * at, 38, V - 8.6, [[46, 3.4]], 1, 4, p.stucco);
    for (const at of [25, 39, 53]) { s.pool(e * at - 4, e * at + 4, V - 15, V - 10, p.marble, p.water, 0.7); s.bench(e * at, 41, 4, 0.7, 0.46); s.brazier(e * at + 3.6, 41, 1.6); }
    // Light courts with round basins.
    labrum(s, e * 36, 26, 3.4, p.marble);
    for (const v of [18, 34]) for (const u of [26, 36, 46]) if (u < 46) s.box(e * u, v, 0, 5, 1.2, 0.5, "#4f7340");
  }
  // The swimming pool with its stepped edge before the columned front.
  s.pool(-44, 44, -V + 5, -19, p.marble, p.water, 0.7);
  for (const u of ROW(16, -42, 42)) s.column(u, -17.4, 0.04, 0.46, 4.4, "corinthian", p.granite, p.marble);
  wallWithDoors(s, "u", -V + 1.4, -45, 45, [], d, 4, p.stucco);
  // Warm hall, then the hot hall: apses with bronze-lined tubs, the great basin in the middle.
  for (const e of EACH) { wallWithDoors(s, "v", e * 12, 14, 38, [[26, 4]], 1.2, 4, p.stucco); s.pool(e * 6, e * 11, 17, 35, p.giallo, p.water, 0.8); wallWithDoors(s, "v", e * 18, 38, V - 8, [[43, 3.6]], d, 4, p.stucco); }
  wallWithDoors(s, "u", 38, -18, 18, [[0, 5]], 1.2, 4, p.stucco);
  s.slab(-17, 17, 39, V - 9, 0.04, p.giallo, 0.04);
  labrum(s, 0, 49, 3, p.porphyry);
  curvedWall(s, 0, V - 8, 7.6, 4, 176, 10, 1, 4, p.stucco); s.pool(-6, 6, V - 9, V - 4.6, p.marble, p.water, 0.8);
  for (const e of EACH) { s.pool(e * 11, e * 17, 45, 56, p.marble, p.water, 0.8); for (const v of [40.6, 57.4]) s.brazier(e * 6, v, 1.8); }
  god(s, "Hygieia", -8.4, 40.6, 2.4, 90, { pose: "draped", attribute: "patera" }); god(s, "Aesculapius", 8.4, 40.6, 2.4, 90, { pose: "draped", attribute: "serpent-staff" });
  for (const [name, u, pose, attribute, headgear] of [["Jupiter, patron of Diocletian", -9.6, "standing", "sceptre", "diadem"], ["Hercules, patron of Maximian", 9.6, "athlete", "none", "none"]] as const) god(s, name, u, -11.4, 2.8, 90, { pose, attribute, headgear });
  god(s, "Venus of the pool", 0, -16.2, 2.3, -90, { pose: "draped", headgear: "diadem" });
  s.label("Cold hall under three cross vaults", 0, 0, 3.4); s.label("Swimming pool, 88 m long", 0, -40, 3); s.label("Warm hall", 0, 26, 3); s.label("Hot hall with three apses", 0, 53, 4.4);
  s.label("West exercise court", -88, -20, 3); s.label("East exercise court", 88, -20, 3); s.label("Changing rooms", 64, -V + 6, 3); s.label("Oil and massage rooms", 88, 34, 3); s.label("Sweat rooms over the hypocaust", 39, 46, 3);
  return s.faces();
}

/** A library of the baths: book cases in the wall niches, reading tables, the statue of Minerva in the end niche. */
export function bibliothecaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, x = U - 12, v0 = -V + 7;
  s.slab(-U + 0.6, U - 0.6, -V + 0.6, V - 0.6, 0, p.marble, 0.04);
  wallWithDoors(s, "u", V - 0.6, -x, x, [], 1, 4, p.stucco); wallWithDoors(s, "u", v0, -x, x, [[-10, 2.4], [0, 3.4], [10, 2.4]], 1, 4, p.stucco);
  for (const e of EACH) {
    wallWithDoors(s, "v", e * x, v0, V - 0.6, [[4, 2.6]], 1, 4, p.stucco); wallWithDoors(s, "v", e * (U - 0.6), v0, V - 3, [], 0.8, 3.6, p.stucco);
    for (const v of [v0, V - 3]) wallWithDoors(s, "u", v, Math.min(e * x, e * U), Math.max(e * x, e * U), v === v0 ? [[e * (x + 6), 2.4]] : [], 0.8, 3.6, p.stucco);
    // Copyists' rooms at both ends.
    for (const v of [0, 6]) { s.box(e * (x + 6), v, 0, 2.6, 1, 0.76, p.wood); s.bench(e * (x + 6), v + 1.1, 2.2, 0.4); s.box(e * (x + 6) - 0.6, v, 0.76, 0.6, 0.4, 0.06, p.lime); s.box(e * (x + 6) + 0.6, v, 0.76, 0.16, 0.16, 0.2, p.terra); }
    s.rack(e * (x + 6), V - 4, 6); s.brazier(e * (x + 2.4), -2, 1.5);
  }
  // Cases: a frame, doors half open, rolls on four shelves.
  for (const u of ROW(10, -x + 3, x - 3)) {
    if (Math.abs(u) < 2.4) continue;
    s.box(u, V - 1.7, 0, 2.6, 0.9, 0.3, p.trav); s.box(u, V - 1.7, 0.3, 2.4, 0.7, 3, p.wood);
    for (const h of [0.7, 1.4, 2.1, 2.8]) for (const k of ROW(6, -0.95, 0.95)) s.box(u + k, V - 2.08, h, 0.24, 0.2, 0.24, p.lime);
  }
  for (const u of ROW(7, -x + 3, x - 3)) if (Math.abs(u) > 3) s.column(u, V - 3.6, 0.04, 0.3, 3.8, "corinthian", p.giallo, p.marble);
  for (const u of [-13, -6.5, 6.5, 13]) { s.box(u, 2.4, 0, 3.4, 1.2, 0.78, p.wood); for (const e of EACH) s.bench(u, 2.4 + e * 1.3, 3, 0.4); s.box(u, 2.4, 0.78, 0.9, 0.5, 0.06, p.lime); s.box(u + 1.2, 2.4, 0.78, 0.12, 0.12, 0.4, p.bronze); s.box(u + 1.2, 2.4, 1.18, 0.14, 0.14, 0.12, p.flame); }
  god(s, "Minerva, keeper of the books", 0, V - 2.4, 2.6, -90, { pose: "armed", attribute: "spear-shield", headgear: "helmet" });
  for (const u of ROW(10, -U + 2, U - 2)) s.column(u, -V + 1, 0.04, 0.4, 4.2, "corinthian", p.granite, p.marble);
  s.label("Greek books from the library of Trajan", -8, V - 2, 4); s.label("Reading hall", 7, 2.4, 2.4); s.label("Desks of the copyists", x + 6, 0, 2);
  return s.faces();
}

/** A round corner hall: a marble floor in rings, eight niches with gods, a basin in the middle under the open eye. */
export function rotundaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, r = Math.min(s.halfU, s.halfV) - 0.6;
  for (const [k, c] of [[1, p.marble], [0.78, p.porphyry], [0.72, p.giallo], [0.4, p.marble]] as const) s.disc(0, 0, (r - 1) * k, 0.02 + (1 - k) * 0.08, c, 28);
  for (let i = 0; i < 4; i++) curvedWall(s, 0, 0, r - 0.7, i * 90 + 8, i * 90 + 82, 8, 1.4, 4.2, p.stucco);
  const gods = [["Mercury", "standing", "patera"], ["Diana", "draped", "bow"], ["Apollo", "draped", "lyre"], ["Bacchus", "athlete", "cornucopia-rudder"]] as const;
  gods.forEach(([name, pose, attribute], i) => { const a = ((i * 90 + 45) * Math.PI) / 180; god(s, name, (r - 2.4) * Math.cos(a), (r - 2.4) * Math.sin(a), 2.3, i * 90 + 225, { pose, attribute }); });
  labrum(s, 0, 0, 1.8, p.granite);
  for (const a of ROW(8, 0.36, 5.86)) { s.bench((r - 4.6) * Math.cos(a), (r - 4.6) * Math.sin(a), 2, 0.5, 0.46, a + Math.PI / 2); }
  for (const a of [0.2, 1.77, 3.34, 4.91]) s.brazier((r - 3) * Math.cos(a), (r - 3) * Math.sin(a), 1.7);
  s.label("Round corner hall of the precinct", 0, 0, 2.6);
  return s.faces();
}

/** Thermae Constantinianae: pool court, cold hall, warm passage, round hot hall, two exercise courts, river gods. */
export function thermaeConstantinianaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, d = 1.2;
  s.slab(-U + 0.6, U - 0.6, -V + 0.6, V - 0.6, 0, p.floor, 0.04); s.slab(-31, 31, -18, 6, 0.04, p.marble, 0.03);
  for (const u of ROW(5, -24, 24)) s.slab(u - 2.6, u + 2.6, -9, -3, 0.07, Math.round(u / 12) % 2 ? p.porphyry : p.giallo, 0.03);
  wallWithDoors(s, "u", -V + 0.6, -U + 0.6, U - 0.6, [[0, 5]], d, 4, p.stucco); wallWithDoors(s, "u", -V + 9, -U + 9, U - 9, [[-38, 4], [0, 7], [38, 4]], 1, 4, p.stucco);
  wallWithDoors(s, "u", -18, -31, 31, [[-20, 4], [0, 6], [20, 4]], d, 4, p.stucco); wallWithDoors(s, "u", 6, -31, 31, [[0, 5], [22, 3.4], [-22, 3.4]], d, 4, p.stucco);
  for (const e of EACH) {
    wallWithDoors(s, "v", e * (U - 0.6), -V + 0.6, V - 0.6, [], d, 4, p.stucco); wallWithDoors(s, "v", e * (U - 9), -V + 9, V, [[-20, 5], [17, 3.4], [40, 3.4]], 1, 4, p.stucco);
    wallWithDoors(s, "v", e * 31, -V + 9, 26, [[-32, 6], [-6, 6], [16, 3.4]], d, 4, p.stucco); wallWithDoors(s, "v", e * 10, 6, 25, [[15, 3.4]], 1, 4, p.stucco);
    wallWithDoors(s, "u", 26, Math.min(e * 14, e * (U - 9)), Math.max(e * 14, e * (U - 9)), [[e * 23, 3.4]], 1, 4, p.stucco);
    s.slab(Math.min(e * 36, e * (U - 13)), Math.max(e * 36, e * (U - 13)), -V + 16, 3, 0.04, SAND, 0.03);
    for (const u of ROW(4, 36, U - 13)) for (const v of [-V + 15.6, 3]) s.column(e * u, v, 0.04, 0.32, 3.8, "corinthian", p.giallo, p.marble);
    for (const v of ROW(4, -30, -4)) { s.box(e * 39, v, 0, 0.3, 0.3, 1.8, p.wood); s.box(e * 39, v, 1.3, 1, 0.14, 0.14, p.wood); s.bench(e * (U - 10.4), v, 3, 0.5, 0.46, Math.PI / 2); s.brazier(e * 33, v + 3, 1.5); }
    s.pool(e * 23, e * 30, -15.6, -9.6, p.marble, p.water, 0.9);
    for (const v of [-16, 4]) s.column(e * 11, v, 0.05, 0.6, 4.4, "corinthian", p.granite, p.marble);
    for (const v of [30, 38]) { s.pool(e * 16, e * 22, v, v + 5, p.marble, p.water, 0.7); s.bench(e * 27, v + 2, 3, 0.6, 0.46, Math.PI / 2); s.brazier(e * 29, v + 5, 1.5); }
    changing(s, -V + 2, 1, e > 0 ? 6 : -U + 12, e > 0 ? U - 12 : -6);
    for (const u of ROW(3, 35, U - 13)) { s.box(e * u, 14, 0, 2, 0.9, 0.74, p.marble); s.jar(e * u + 1.8, 14, 0.3, 0.9); s.rack(e * u, 9, 2.6); }
    for (const v of ROW(5, -30, 40)) { couch(s, e * (U - 4.8), v, Math.PI / 2); }
  }
  s.pool(-23, 23, -41, -23, p.marble, p.water, 0.7);
  for (const u of [-6, 6]) s.pool(u - 2, u + 2, 10, 20, p.giallo, p.water, 0.8);
  // The round hot hall with tubs in its niches.
  curvedWall(s, 0, 38, 12.6, -250, -110 + 0, 16, 1.2, 4, p.stucco); curvedWall(s, 0, 38, 12.6, 290, 430, 16, 1.2, 4, p.stucco);
  s.disc(0, 38, 11.6, 0.05, p.giallo, 28); labrum(s, 0, 38, 2.4, p.porphyry);
  for (const deg of [10, 90, 170]) { const a = (deg * Math.PI) / 180, u = 8.6 * Math.cos(a), v = 38 + 8.6 * Math.sin(a); s.pool(u - 2, u + 2, v - 1.7, v + 1.7, p.marble, p.water, 0.7); }
  god(s, "Constantine Augustus", 0, -14.6, 2.8, -90, { pose: "armed", attribute: "spear", headgear: "diadem" });
  god(s, "The Nile", -8, -20.4, 2.2, -90, { pose: "draped", attribute: "cornucopia-rudder" }); god(s, "The Tiber", 8, -20.4, 2.2, -90, { pose: "draped", attribute: "cornucopia-rudder" });
  for (const [name, u, attribute] of [["Castor", -5, "spear"], ["Pollux", 5, "spear"]] as const) god(s, name, u, -V + 11, 2.6, 90, { pose: "athlete", attribute });
  s.label("Cold hall", 0, -5, 3.4); s.label("Round hot hall", 0, 38, 3.4); s.label("Open pool", 0, -32, 2.6); s.label("Exercise court", 42, -16, 3); s.label("Changing rooms", -26, -V + 5, 2.6);
  return s.faces();
}

/** Thermae Novati: the apsed hall with its pool, three heated rooms in a row and the stokers' yard. */
export function thermaeNovatiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, mid = (2 - V) / 2;
  s.slab(-U + 0.5, U - 7, -V + 0.5, 2, 0, p.marble, 0.05); s.slab(-U + 4, U - 14, 2, V - 0.5, 0, p.coccio, 0.05);
  wallWithDoors(s, "u", -V + 0.5, -U + 0.5, U - 7, [], 0.8, 3.8, p.brick); wallWithDoors(s, "u", 2, -U + 0.5, U - 7, [[-U + 9, 2], [-6, 2], [6, 2]], 0.8, 3.8, p.brick);
  wallWithDoors(s, "v", -U + 0.5, -V + 0.5, 2, [[mid, 2.8]], 0.8, 3.8, p.brick); curvedWall(s, U - 7, mid, 5.8, -90, 90, 10, 0.8, 3.8, p.brick);
  wallWithDoors(s, "u", V - 0.5, -U + 4, U - 14, [], 0.8, 3.6, p.brick); for (const u of [-U + 4, -14, 0, U - 14]) wallWithDoors(s, "v", u, 2, V - 0.5, u === -14 || u === 0 ? [[5, 1.8]] : [], 0.7, 3.6, p.brick);
  s.pool(U - 11, U - 3, mid - 3.4, mid + 3.4, p.marble, p.water, 0.9);
  for (const u of ROW(6, -U + 5, U - 13)) for (const v of [-V + 2, 0.4]) s.column(u, v, 0.05, 0.36, 4, "corinthian", p.granite, p.marble);
  for (const u of ROW(4, -U + 8, U - 18)) { s.bench(u, -V + 3.4, 3, 0.6); s.rack(u, -V + 1.4, 3); s.brazier(u + 2.6, -V + 3.2, 1.4); }
  labrum(s, -4, mid, 1.6, p.porphyry);
  for (const u of [-19, -7, 7]) { s.pool(u - 2.6, u + 2.6, V - 4.6, V - 1.2, p.giallo, p.water, 0.7); s.bench(u + 3.6, 4.6, 1.6, 0.6); }
  s.box(U - 11, V - 4, 0, 2.4, 2.4, 1.4, p.brick); s.box(U - 12.3, V - 4, 0.2, 0.3, 1, 0.8, p.flame); s.stack(U - 5, V - 4, 3, 1.6, 1.4, p.wood, 5);
  god(s, "Venus", U - 13.4, -V + 3.8, 2, 90, { pose: "draped", headgear: "diadem" }); god(s, "Aesculapius", -U + 3, 0.2, 2, -45, { pose: "draped", attribute: "serpent-staff" });
  s.label("Hall with a plunge pool in the apse", -4, mid, 3); s.label("Heated rooms", -7, 5, 2.4); s.label("Stokers' yard", U - 9, V - 4, 2.4);
  return s.faces();
}

/** Balneum of Naeratius: a private suite with a round sweat room, painted dining couches and a fountain court. */
export function balneumNaeratiiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV;
  s.slab(-U + 0.5, U - 0.5, -V + 0.5, V - 0.5, 0, p.floor, 0.04);
  wallWithDoors(s, "u", -V + 0.5, -U + 0.5, U - 0.5, [], 0.7, 3.6, p.stucco); wallWithDoors(s, "u", V - 9, -U + 0.5, 4, [[-U + 6.5, 1.8], [0, 1.8]], 0.6, 3.6, p.stucco);
  wallWithDoors(s, "v", -U + 0.5, -V + 0.5, V - 9, [], 0.7, 3.6, p.stucco); wallWithDoors(s, "v", 4, -V + 0.5, V - 9, [[-5, 2]], 0.6, 3.6, p.stucco); wallWithDoors(s, "v", -9, -V + 0.5, V - 9, [[-5, 1.8]], 0.6, 3.6, p.stucco);
  wallWithDoors(s, "v", U - 8, -V + 0.5, V - 0.5, [[-6, 1.8], [6, 1.8]], 0.6, 3.6, p.stucco); wallWithDoors(s, "v", U - 0.5, -V + 0.5, V - 0.5, [], 0.7, 3.6, p.stucco); wallWithDoors(s, "u", 0, U - 8, U - 0.5, [], 0.5, 3.4, p.stucco);
  s.pool(-U + 2, -11, -V + 2, -V + 7, p.marble, p.water, 0.8); s.pool(-6.6, 2, -V + 2, -V + 5.6, p.giallo, p.water, 0.7);
  curvedWall(s, -U + 6.5, V - 5, 4.4, -60, 240, 14, 0.5, 3.4, p.brick); s.disc(-U + 6.5, V - 5, 4, 0.05, p.porphyry, 20); labrum(s, -U + 6.5, V - 5, 1.1, p.marble);
  for (const u of [-U + 5, -14]) { s.bench(u, 1.4, 2.8, 0.6); s.brazier(u + 2.2, 1.6, 1.3); }
  for (const u of [-6.4, 0.6]) { s.box(u, 0.8, 0, 2, 0.8, 0.74, p.marble); s.jar(u + 1.5, 1.4, 0.26, 0.8); }
  s.pool(8.5, 15.5, -3.5, 5.5, p.marble, p.water, 0.5); for (const v of ROW(6, -V + 1.6, V - 1.6)) s.column(5.8, v, 0.04, 0.24, 3.4, "ionic", p.marble, p.trav);
  for (const v of [-7.4, 6.6]) { couch(s, U - 3, v); couch(s, U - 3, v - 2.8); s.box(U - 5.6, v - 1.4, 0, 0.8, 0.8, 0.6, p.giallo); s.brazier(U - 1.6, v - 1.4, 1.2); }
  god(s, "Venus with a dolphin", 12, -V + 3.4, 1.9, 90, { pose: "draped", headgear: "diadem" }); god(s, "Portrait of Naeratius Cerealis", 6.8, V - 3, 1.9, -45, { pose: "orator", attribute: "scroll" });
  s.label("Cold pool", -U + 6, -V + 4, 2.4); s.label("Round sweat room", -U + 6.5, V - 5, 2.4); s.label("Fountain court", 12, 1, 2.2); s.label("Rest rooms with couches", U - 4, 5, 2.2);
  return s.faces();
}

/** The settling tanks of three aqueducts: fourteen low vaults, the pipes to the baths and the keeper's bench. */
export function piscinaeTepulaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, bay = (2 * U) / 7;
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.coccio, 0.05);
  for (const v of EACH) wallWithDoors(s, "u", v * (V - 0.5), -U + 0.5, U - 0.5, [], 0.9, 3.6, p.brick);
  for (const e of EACH) wallWithDoors(s, "v", e * (U - 0.5), -V + 0.5, V - 0.5, [[0, 2]], 0.9, 3.6, p.brick);
  for (let i = 1; i < 7; i++) for (const e of EACH) s.wall(-U + i * bay, e * 1.6, -U + i * bay, e * (V - 0.6), 0.6, 3.4, p.coccio);
  for (let i = 0; i < 7; i++) for (const e of EACH) { const u = -U + (i + 0.5) * bay; if (i === 3 && e > 0) continue; s.pool(Math.max(u - bay / 2 + 0.5, -U + 1.1), Math.min(u + bay / 2 - 0.5, U - 1.1), e * 2.2, e * (V - 1.1), p.coccio, p.water, 1); s.box(u, e * (V - 1.2), 1.4, 0.5, 0.2, 1, p.bronze); }
  s.box(0, V - 3, 0, 2, 0.9, 0.76, p.wood); s.bench(0, V - 4.4, 1.6, 0.4); s.rack(0, V - 1.4, 3.6);
  for (const u of [-U + 2, -5.6, 5.6, U - 2]) s.brazier(u, 0, 1.2);
  s.label("Tanks of the Marcia, Tepula and Iulia", 0, 0, 3); s.label("Keeper of the water", 0, V - 3, 2);
  return s.faces();
}
