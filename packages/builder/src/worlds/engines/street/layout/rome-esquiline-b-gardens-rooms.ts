// Cutaway interiors of the AD 320 Esquiline gardens and their edge (pure CitySolids): the sanctuary of Isis and
// Serapis, the portico, hall and round room of the Horti Lamiani, the barracks of the second cohort of firemen and
// the domus with the Odyssey landscapes.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { egyptianSphinx } from "./ancient-statue-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { PLAN_FLOOR } from "./rome-aventine-plan-frame.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";
import { curvedWall, stibadium } from "./rome-esquiline-b-interiors.ts";
import { couch, god, roundTable } from "./rome-esquiline-b-sessorium-rooms.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const DARK = "#4d574a";

/** The Iseum: porticoes with benches and incubation beds, the long basin with sphinxes, two cellas with their gods. */
export function iseumRegioIIIFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV;
  s.slab(-U + 1, U - 1, -V + 1, V - 1, 0, p.floor, 0.04);
  for (const v of [-1, 1] as const) {
    s.wall(-U + 0.5, v * (V - 0.5), U - 0.5, v * (V - 0.5), 0.8, 3.8, p.brick);
    for (const u of ROW(16, -U + 4, U - 3)) s.column(u, v * (V - 6), 0.04, 0.34, 4.2, "corinthian", p.granite, p.marble);
    for (const u of ROW(9, -U + 8, 14)) { s.bench(u, v * (V - 1.7), 3.4, 0.6, 0.46); s.brazier(u + 2.6, v * (V - 2), 1.5); }
    // Painted Nile scenes on the back wall over the benches.
    ROW(12, -U + 6, 16).forEach((u, i) => s.box(u, v * (V - 1), 1.1, 4.2, 0.1, 1.8, i % 3 === 0 ? "#7fa3ad" : i % 3 === 1 ? p.giallo : p.cloth));
  }
  s.wall(U - 0.5, -V + 0.5, U - 0.5, V - 0.5, 0.8, 3.8, p.brick);
  for (const v of [-1, 1]) { s.wall(-U + 0.5, v * 9, -U + 0.5, v * (V - 0.5), 0.8, 3.8, p.brick); s.box(-U + 2, v * 6.2, 0, 3.6, 5.8, 3.8, p.stucco); }
  s.pool(-22, 14, -3.4, 3.4, p.marble, p.water, 0.55);
  for (const u of [-18, -9, 0, 9]) for (const v of [-1, 1] as const) egyptianSphinx(s.m, s.at(u, v * 5.6), PLAN_FLOOR, s.heading(0, -v), 2.4, DARK, p.marble);
  s.label("Basin of the Nile between sphinxes", -4, 0, 1.6);
  for (const v of [-1, 1] as const) {
    const at = v * 9, name = v < 0 ? "Isis" : "Serapis";
    for (const [k, h] of [[0, 0.2], [1, 0.4], [2, 0.6]] as const) s.box(19 + k * 0.5, at, 0.04, 0.5, 8, h, p.trav);
    s.slab(20, U - 3, at - 6.2, at + 6.2, 0.6, p.marble, 0.1);
    s.wall(24.4, at - 5, U - 3.6, at - 5, 0.6, 3.8, p.stucco); s.wall(24.4, at + 5, U - 3.6, at + 5, 0.6, 3.8, p.stucco); s.wall(U - 3.8, at - 5, U - 3.8, at + 5, 0.6, 3.8, p.stucco);
    for (const w of [-1, 1]) { s.wall(24.4, at + w * 1.6, 24.4, at + w * 5, 0.5, 3.6, p.stucco); s.brazier(26, at + w * 3.4, 1.9); s.box(30, at + w * 4, 0.7, 5, 0.6, 0.7, p.wood); s.jar(28.4, at + w * 4, 0.2, 1.3); }
    for (const w of [-4.6, -1.6, 1.6, 4.6]) s.column(21, at + w, 0.7, 0.4, 3.6, "corinthian", p.granite, p.marble);
    if (v < 0) s.statue(U - 6, at, { heightM: 3, pose: "draped", attribute: "patera", headgear: "diadem", body: p.marble, drapery: DARK, accent: p.gilt, pedestalH: 1, pedestalStone: p.trav, baseM: 0.7, yawDeg: 180 });
    else s.throne(U - 6, at, 3, 180, { body: p.gilt, headgear: "modius", pedestalH: 0.9, baseM: 0.7 });
    s.label(name, U - 6, at, 5.6);
    s.altar(17, at, 1.6, 1.1, 1.2); s.box(17, at, 1.2, 0.5, 0.4, 0.2, p.flame);
  }
  god(s, "Harpocrates", 16, -1.8, 1.6, 180, { pose: "athlete", attribute: "cornucopia-rudder" });
  god(s, "Anubis", 16, 1.8, 1.8, 180, { pose: "standing", attribute: "sceptre" });
  // Beds for those who sleep here to be healed, and the jars of Nile water at the door.
  for (const u of ROW(5, -U + 9, -U + 25)) couch(s, u, V - 3.6);
  s.label("Beds for sleepers who hope to be healed", -U + 17, V - 3.6, 2);
  for (const v of ROW(5, -3, 3)) s.jar(-U + 5.4, v * 1.4, 0.26, 0.9);
  return s.faces();
}

/** Sculpture gallery, marble hall, heated rooms and round room of the imperial garden palace. */
export function hortiLamianiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, vc = V - 6, e0 = U - 6;
  // The portico: two aisles on alabaster floors, painted back wall, statues between the piers, couches in the round ends.
  s.slab(-e0, e0, vc - 5.8, vc + 5.6, 0, p.giallo, 0.04);
  for (const e of [-1, 1]) { s.disc(e * e0, vc, 5.6, 0.05, p.marble, 20); curvedWall(s, e * e0, vc, 5.6, e > 0 ? -88 : 92, e > 0 ? 88 : 268, 10, 0.5, 3.6, p.stucco); stibadium(s, e * (e0 + 1.4), vc, 2.4, e > 0 ? 0 : 180); }
  s.wall(-e0, vc + 5.6, e0, vc + 5.6, 0.7, 3.8, p.stucco);
  ROW(18, -e0 + 3, e0 - 3).forEach((u, i) => s.box(u, vc + 5.2, 0.9, 3.6, 0.1, 2.2, i % 2 ? p.cloth : "#5d7f4d"));
  for (const u of ROW(28, -e0, e0)) s.column(u, vc - 5.6, 0.04, 0.24, 3.8, "corinthian", p.giallo, p.gilt);
  for (const u of ROW(19, -e0 + 2, e0 - 2)) s.box(u, vc, 0.04, 0.9, 0.9, 3.4, p.stucco);
  const gods = [["Venus tying her sandal", "draped", "none", "diadem"], ["Hercules", "athlete", "none", "none"], ["Terpsichore", "draped", "lyre", "none"], ["Minerva", "armed", "spear-shield", "helmet"], ["Bacchus", "athlete", "patera", "none"], ["Polyhymnia", "draped", "scroll", "none"], ["Apollo", "athlete", "lyre", "none"], ["Diana", "draped", "bow", "none"], ["Ceres", "draped", "sceptre", "diadem"]] as const;
  gods.forEach(([name, pose, attribute, headgear], i) => god(s, name, -e0 + 6.5 + i * ((2 * e0 - 13) / 8), vc + 3.4, 2, -90, { pose, attribute, headgear }));
  for (const u of ROW(8, -e0 + 9, e0 - 9)) { s.brazier(u, vc - 2.4, 1.6); s.bench(u + 3, vc - 2.4, 2.4, 0.6, 0.46); }
  s.label("Portico on alabaster columns with the imperial statues", 0, vc, 3.6);
  // The basin outside it.
  s.pool(-27, 20, vc - 12.9, vc - 8, p.marble, p.water, 0.6);
  for (const u of [-24, -17, -10, -3, 4, 11, 18]) s.box(u, vc - 10.4, 0.6, 0.12, 0.12, 1.2, p.gilt);
  s.label("Long basin", -3, vc - 10.4, 2.2);
  const H = -V + 3.3;
  // Marble hall with its inlaid walls: a dining room for the court.
  s.slab(23.4, 40.6, H + 0.4, H + 12.6, 0, p.porphyry, 0.05); s.slab(25, 39, H + 2, H + 11, 0.05, p.floor, 0.03);
  s.wall(23.3, H + 0.4, 40.7, H + 0.4, 0.6, 3.8, p.marble); s.wall(23.3, H + 0.4, 23.3, H + 12.6, 0.6, 3.8, p.marble); s.wall(40.7, H + 0.4, 40.7, H + 12.6, 0.6, 3.8, p.marble);
  ROW(6, 25, 39).forEach((u, i) => s.box(u, H + 0.8, 0.7, 2.2, 0.1, 2.4, i % 2 ? p.giallo : p.porphyry));
  for (const [u, v, turn] of [[29, H + 4, 0], [35, H + 4, 0], [26.4, H + 7, Math.PI / 2], [37.6, H + 7, Math.PI / 2]] as const) couch(s, u, v, turn);
  roundTable(s, 30, H + 7, 0.8); roundTable(s, 34, H + 7, 0.8);
  for (const u of [24.6, 39.4]) for (const v of [1.8, 11.4]) s.brazier(u, H + v, 1.9);
  s.throne(32, H + 2, 2, 90, { headgear: "diadem", pedestalH: 0.5 });
  s.label("Marble hall set for a court dinner", 32, H + 7, 2.4);
  // Heated rooms next to it: bed, chest, writing table.
  s.slab(6.4, 23, -V + 0.4, -V + 8.6, 0, p.floor, 0.04);
  for (const u of [6.4, 14.6]) s.wall(u, -V + 0.4, u, -V + 8.6, 0.5, 3.4, p.stucco);
  s.wall(6.4, -V + 0.4, 23, -V + 0.4, 0.5, 3.4, p.stucco);
  couch(s, 9, -V + 2); s.box(12.6, -V + 1.4, 0, 1.4, 0.7, 0.8, p.wood); roundTable(s, 11, -V + 4.6); s.brazier(8, -V + 6.6, 1.4);
  s.box(18.6, -V + 3.4, 0, 2.2, 1, 0.76, p.wood); s.box(18.4, -V + 3.4, 0.76, 0.7, 0.4, 0.08, p.lime); s.bench(18.6, -V + 4.6, 1.6, 0.4); s.rack(18.8, -V + 1, 5); s.brazier(21.6, -V + 6.6, 1.4);
  s.label("Bedroom and writing room", 14.6, -V + 4, 2.6);
  // Round room: a warm bath under its dome.
  const cu = -36, cv = -V + 9;
  s.disc(cu, cv, 6.6, 0.04, p.marble, 24); curvedWall(s, cu, cv, 6.7, 0, 300, 20, 0.5, 3.6, p.stucco);
  s.pool(cu - 2.6, cu + 2.6, cv - 2.6, cv + 2.6, p.giallo, p.water, 0.5);
  for (const k of [0, 1, 2, 3]) { const a = (k * Math.PI) / 2 + Math.PI / 4; s.bench(cu + 5 * Math.cos(a), cv + 5 * Math.sin(a), 2.4, 0.6, 0.46, a + Math.PI / 2); s.brazier(cu + 5.2 * Math.cos(a + 0.6), cv + 5.2 * Math.sin(a + 0.6), 1.5); }
  s.label("Round bath", cu, cv, 1.8);
  // Gardeners at the beds: tools, pots, a barrow of earth.
  for (const u of [-22, -10, 2, 14]) { s.box(u, -V + 12.2, 0, 9, 4.2, 0.4, "#4f7340"); s.box(u, -V + 12.2, 0.3, 8, 3.2, 0.3, u % 4 ? "#a8483a" : "#c9a13c"); }
  s.rack(-22, -V + 7, 4); for (const k of ROW(6, -26.6, -18)) s.jar(k, -V + 5, 0.3, 0.6);
  s.label("Gardeners' store", -22, -V + 6, 2.4);
  return s.faces();
}

function squad(s: Scene, u: number, v: number, turn: number): void {
  const c = Math.cos(turn), n = Math.sin(turn);
  for (const d of [-1.4, 1.4]) s.bunk(u + c * d, v + n * d, turn + Math.PI / 2);
  s.box(u, v, 0, 0.7, 0.5, 0.5, s.p.wood, turn);
}

/** Barracks of the second cohort: sleeping rooms, pump and bucket stores, the shrine, the court with its fountain. */
export function castraVigilumIIFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, w = 8.4;
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.trav, 0.04);
  s.wall(-U + 0.4, V - 0.4, U - 0.4, V - 0.4, 0.8, 3.6, p.brick); s.wall(-U + 0.4, -V + 0.4, -U + 0.4, V - 0.4, 0.8, 3.6, p.brick); s.wall(U - 0.4, -V + 0.4, U - 0.4, V - 0.4, 0.8, 3.6, p.brick);
  for (const e of [-1, 1]) { s.wall(e * 3, -V + 0.4, e * (U - 0.4), -V + 0.4, 0.8, 3.6, p.brick); s.wall(e * 3, -V + 0.4, e * 3, -V + 5, 0.7, 3.4, p.brick); s.wall(e * 3, -V + 5, e * 9, -V + 5, 0.5, 3.4, p.brick); s.wall(e * 11, -V + 5, e * (U - w), -V + 5, 0.5, 3.4, p.brick); }
  const rooms = Math.floor((2 * U - 2 * w) / 6.4), pitch = (2 * U - 2 * w) / rooms;
  for (let i = 0; i <= rooms; i++) s.wall(-U + w + i * pitch, V - w, -U + w + i * pitch, V - 0.6, 0.5, 3.4, p.brick);
  for (let i = 0; i < rooms; i++) { const u = -U + w + (i + 0.5) * pitch; s.wall(u - pitch / 2, V - w, u - 0.8, V - w, 0.5, 3.4, p.brick); s.wall(u + 0.8, V - w, u + pitch / 2, V - w, 0.5, 3.4, p.brick); squad(s, u, V - 3.4, 0); s.brazier(u + 0.9, V - 6.6, 1.3); }
  s.label("Sleeping rooms, eight men to a room", 0, V - 4, 3);
  // West: pumps, hooks, axes, ladders and buckets. East: guard room, kitchen and stable.
  for (const v of ROW(4, -V + w + 2, V - w - 3)) { s.box(-U + 3.6, v, 0.4, 2.4, 1.1, 0.8, p.wood); s.box(-U + 3.2, v, 1.2, 0.4, 0.4, 0.8, p.bronze); s.box(-U + 4, v, 1.2, 0.4, 0.4, 0.8, p.bronze); s.box(-U + 3.6, v, 2, 2.6, 0.1, 0.1, p.wood); s.rack(-U + 1.4, v + 1.6, 2.8, Math.PI / 2); }
  for (const v of ROW(9, -V + w, V - w - 2)) s.jar(-U + 6.6, v, 0.22, 0.5);
  s.label("Pumps, hooks and leather buckets", -U + 4, 0, 3);
  s.box(U - 1.8, -4, 0, 1.6, 4, 0.9, p.brick); s.box(U - 1.8, -4, 0.9, 0.7, 1.4, 0.14, p.flame); s.counter(U - 5.4, -4, 4, Math.PI / 2); s.label("Kitchen", U - 3.4, -4, 2.2);
  for (const v of [4, 7.4]) { s.box(U - 4, v, 0, 4, 1.1, 0.76, p.wood); s.bench(U - 4, v - 1.1, 3.8, 0.4); s.bench(U - 4, v + 1.1, 3.8, 0.4); }
  s.label("Mess tables", U - 4, 5.7, 2.2); s.brazier(U - 6.8, 1, 1.5);
  for (const e of [-1, 1]) { s.box(e * 8, -V + 2.4, 0, 2.2, 1, 0.76, p.wood); s.bench(e * 8, -V + 3.5, 1.6, 0.4); s.rack(e * 13, -V + 1.4, 3.6); s.brazier(e * 5, -V + 4, 1.4); }
  s.label("Guard room with the duty roll", -8, -V + 2.6, 2.2); s.label("Office of the tribune", 8, -V + 2.6, 2.2);
  for (const u of ROW(9, -U + w + 2.4, U - w - 2.4)) s.box(u, V - w - 2.4, 0.04, 0.8, 0.8, 3.4, p.brick);
  for (const e of [-1, 1]) for (const v of ROW(8, -V + 6, V - w - 5.8)) s.box(e * (U - w - 2.4), v, 0.04, 0.8, 0.8, 3.4, p.brick);
  for (const u of [-2, 2]) for (const v of [-2, 2]) s.column(u, -18.3 + v, 0.04, 0.28, 3.4, "corinthian", p.granite, p.marble);
  s.pool(-3.5, 3.5, -6.2, -1.8, p.marble, p.water, 0.8); s.box(0, -4, 0.8, 0.9, 0.9, 1.2, p.porphyry);
  s.statue(0, 9, { heightM: 2.2, pose: "armed", headgear: "diadem", attribute: "sceptre", body: p.gilt, pedestalH: 1.4, pedestalStone: p.trav, yawDeg: -90 });
  s.label("Shrine of the emperor", 0, 9, 4.4); s.altar(0, 6);
  for (const u of [-1, 1]) { s.brazier(u * 2.4, 6, 1.6); s.brazier(u * 6, -4, 1.6); s.brazier(u * 4, -17, 1.6); }
  god(s, "Vulcan", -8, 9, 1.9, -90, { pose: "standing", attribute: "sceptre" });
  s.label("Four-column porch behind the gate", 0, -18.3, 4.2);
  return s.faces();
}

/** Domus of the Odyssey landscapes: street rooms, the long room under the frieze, the garden portico. */
export function domusGraziosaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, x = -U + 9, sky = "#7fa3ad", sea = "#567f8c", rock = "#a98f5e";
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.floor, 0.04);
  for (const v of [-1, 1]) s.wall(-U + 0.3, v * (V - 0.3), U - 0.3, v * (V - 0.3), 0.5, 3.4, p.tufa);
  s.wall(-U + 0.3, -V + 0.3, -U + 0.3, -1, 0.5, 3.4, p.tufa); s.wall(-U + 0.3, 1, -U + 0.3, V - 0.3, 0.5, 3.4, p.tufa); s.wall(U - 0.3, -V + 0.3, U - 0.3, V - 0.3, 0.5, 3.4, p.tufa);
  s.wall(x, -V + 4.6, x, -1, 0.35, 3.2, p.stucco); s.wall(x, 1, x, V - 0.4, 0.35, 3.2, p.stucco);
  s.wall(-U + 0.4, -1.4, x - 1.6, -1.4, 0.3, 3, p.stucco); s.wall(-U + 0.4, 1.4, x - 1.6, 1.4, 0.3, 3, p.stucco);
  s.wall(x, -V + 4.4, 1.5, -V + 4.4, 0.35, 2.4, p.stucco); s.wall(3.5, -V + 4.4, U - 0.4, -V + 4.4, 0.35, 2.4, p.stucco);
  // The Odyssey frieze between red pilasters, high on the wall of the long room: sky, sea, cliffs and ships.
  ROW(8, x + 1.2, U - 1.4).forEach((u, i) => {
    s.box(u, -V + 0.62, 0.05, 1.7, 0.08, 0.7, p.granite); s.box(u, -V + 0.62, 0.8, 1.6, 0.08, 0.9, p.giallo);
    s.box(u, -V + 0.62, 1.8, 1.7, 0.1, 1.4, sky); s.box(u, -V + 0.68, 1.8, 1.7, 0.1, 0.5, sea); s.box(u + (i % 2 ? 0.4 : -0.4), -V + 0.74, 1.8, 0.6, 0.08, 0.9 + (i % 3) * 0.14, rock);
    if (i % 2) s.box(u - 0.4, -V + 0.78, 2.1, 0.5, 0.06, 0.12, p.wood);
    s.box(u - 0.94, -V + 0.72, 0.05, 0.18, 0.18, 3.2, p.cloth);
  });
  s.label("Odyssey landscapes on the wall", (x + U) / 2, -V + 1, 3.8);
  couch(s, x + 3, -V + 2); couch(s, x + 6.4, -V + 2); roundTable(s, x + 4.7, -V + 3.1); couch(s, U - 6, -V + 2); s.box(U - 2, -V + 2, 0, 1.4, 0.7, 1, p.wood);
  s.brazier(x + 1, -V + 3.4, 1.3); s.brazier(U - 3.4, -V + 3.4, 1.3);
  // Street rooms: vestibule, kitchen, bedroom.
  s.box(-U + 2.2, V - 1.3, 0, 3, 0.9, 0.9, p.brick); s.box(-U + 1.8, V - 1.3, 0.9, 0.5, 0.4, 0.12, p.flame); for (const u of [4.4, 5.1, 5.8]) s.jar(-U + u, V - 1.2, 0.26, 0.9); s.box(-U + 4, V - 3.6, 0, 1.8, 0.8, 0.78, p.wood);
  s.label("Kitchen", -U + 3.4, V - 2.4, 2.2);
  couch(s, -U + 2.6, -V + 2); s.box(-U + 5.6, -V + 1.3, 0, 1.2, 0.6, 0.7, p.wood); s.brazier(-U + 6.6, -V + 3.4, 1.2); s.rack(-U + 3, -2.2, 3); s.label("Bedroom", -U + 2.6, -V + 2, 2);
  s.brazier(-U + 1.2, 0.9, 1.1); s.bench(-U + 4, 1, 2, 0.4);
  // Garden with its portico, basin and household gods.
  s.slab(x + 0.4, U - 4.4, 0.2, V - 0.6, 0.04, "#5d7f4d", 0.04);
  for (const u of ROW(5, x + 0.4, U - 4.4)) s.column(u, -V + 6.6, 0.04, 0.22, 3, "corinthian", p.stucco, p.marble);
  const mid = (x + U - 4) / 2;
  s.pool(mid - 2.5, mid + 2.5, 1.6, 3.6, p.marble, p.water, 0.5);
  for (const u of [x + 1.4, U - 5.4]) s.box(u, 4, 0.08, 1, 3.6, 0.5, "#4f7340");
  s.wall(U - 4, -V + 4.6, U - 4, 0.6, 0.3, 3, p.stucco); s.wall(U - 4, 2.6, U - 4, V - 0.4, 0.3, 3, p.stucco);
  s.rack(U - 2, V - 1, 2.6); s.box(U - 2, 3.4, 0, 1.6, 0.8, 0.76, p.wood); s.bench(U - 2, 2.4, 1.4, 0.4); s.brazier(U - 1, 0, 1.2); s.label("Study with book rolls", U - 2, 3.4, 2.2);
  god(s, "Pan with the nymphs of the grotto", mid, 5.6, 1.3, -90, { pose: "athlete" });
  for (const [name, u] of [["Lar", x + 0.9], ["Penates", x + 1.7]] as const) { s.statue(u, V - 1, { heightM: 0.7, pose: "standing", attribute: "patera", body: p.bronze, pedestalH: 0.9, pedestalStone: p.marble, yawDeg: -90 }); s.label(name, u, V - 1, 2.2); }
  return s.faces();
}
