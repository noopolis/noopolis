// Cutaway interiors of the AD 320 sanctuaries of the Quirinal and the Via Lata (pure CitySolids): each cella holds its own
// god, altar and gifts, so that no two rooms look alike. Same axes as the exteriors, fronts along +u.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { curvedWall, stibadium } from "./rome-esquiline-b-interiors.ts";
import { god } from "./rome-esquiline-b-sessorium-rooms.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";
import { wallWithDoors } from "./rome-quirinal-baths-rooms.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const EACH = [-1, 1] as const;
const DARK = "#4d574a";

/** A cella between its columns: floor, side and back walls, a door to the porch, the porch columns and two lamps. */
function cella(s: Scene, box: readonly [u0: number, u1: number, half: number], look: { wall: Scene["p"]["marble"]; floor: Scene["p"]["marble"]; band: Scene["p"]["marble"]; door: number; cols: number; shaft: Scene["p"]["marble"]; order: "corinthian" | "ionic" | "tuscan" | "doric" }): void {
  const { p } = s, [u0, u1, half] = box, U = s.halfU, V = s.halfV;
  s.slab(-U + 0.2, U * 0.68, -V + 0.2, V - 0.2, 0, p.trav, 0.04); s.slab(u0, u1, -half, half, 0.04, look.floor, 0.03); s.slab(u0 + 1.4, u1 - 1, -half * 0.42, half * 0.42, 0.07, look.band, 0.03);
  for (const v of EACH) wallWithDoors(s, "u", v * half, u0, u1, [], 0.8, 3.9, look.wall);
  wallWithDoors(s, "v", u0, -half, half, [], 0.8, 3.9, look.wall); wallWithDoors(s, "v", u1, -half, half, [[0, look.door]], 0.8, 3.9, look.wall);
  for (const v of ROW(look.cols, -V + 0.9, V - 0.9)) s.column(U * 0.68 - 0.9, v, 0.04, 0.42, 4.2, look.order, look.shaft, p.marble);
  for (const v of EACH) { s.box(u1 + 0.1, v * (look.door / 2 + 0.7), 0.04, 0.2, 1.3, 3.4, p.bronze); s.brazier(u1 - 1.4, v * (half - 1), 1.7); s.brazier(u0 + 1.4, v * (half - 1.1), 1.7); }
}

/** Gifts on long tables and shelves: bowls, figures and wreaths; `u0..u1` along the side walls. */
function gifts(s: Scene, u0: number, u1: number, v: number, n: number): void {
  const { p } = s;
  for (const e of EACH) for (const [i, u] of ROW(n, u0, u1).entries()) { s.box(u, e * v, 0.07, 1.5, 0.6, 0.8, p.marble); s.box(u - 0.4, e * v, 0.87, 0.24, 0.24, 0.2 + (i % 3) * 0.16, i % 2 ? p.gilt : p.bronze); s.box(u + 0.3, e * v, 0.87, 0.34, 0.34, 0.1, i % 2 ? p.bronze : p.terra); }
}

/** Templum Serapidis: the giant cella with Serapis enthroned under a lamp crown, Isis and Harpocrates, Cerberus, the
 *  sacred water, priests' benches and the crypt steps, the double row of the porch in front. */
export function serapisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, w = V - 11;
  s.slab(-U + 0.4, U - 6, -V + 0.4, V - 0.4, 0, p.trav, 0.04); s.slab(-U + 4, 12, -w, w, 0.04, p.marble, 0.03);
  for (const u of ROW(6, -U + 10, 7)) for (const v of ROW(4, -10, 10)) s.slab(u - 2, u + 2, v - 2, v + 2, 0.07, (Math.round(u) + Math.round(v)) % 2 ? p.porphyry : p.granite, 0.03);
  for (const v of EACH) wallWithDoors(s, "u", v * w, -U + 4, 12, [], 1.6, 4.4, p.stucco);
  wallWithDoors(s, "v", -U + 4, -w, w, [], 1.6, 4.4, p.stucco); wallWithDoors(s, "v", 12, -w, w, [[0, 6.4]], 1.6, 4.4, p.stucco);
  for (const u of [U - 8, U - 14]) for (const v of ROW(12, -V + 2.4, V - 2.4)) s.stub(u, v, 0.04, 0.98, 3.4, p.marble);
  for (const v of EACH) { for (const u of ROW(9, -U + 2.4, U - 20)) s.stub(u, v * (V - 2.4), 0.04, 0.98, 3.4, p.marble); for (const u of ROW(7, -U + 8, 8)) s.column(u, v * (w - 2.6), 0.07, 0.42, 4.3, "corinthian", p.porphyry, p.gilt); }
  for (const k of [0, 1, 2]) s.box(-U + 8.4 - k * 0.3, 0, 0.07 + k * 0.3, 8 - k * 0.9, 9 - k * 1.4, 0.3, k % 2 ? p.porphyry : p.marble);
  s.throne(-U + 7.6, 0, 5.4, 0, { body: p.gilt, headgear: "modius", pedestalH: 0.6, baseM: 0.97 });
  s.label("Serapis enthroned, a corn measure on his head", -U + 7.6, 0, 7.6);
  s.box(-U + 10.6, 2.8, 0.97, 1.4, 0.6, 0.8, DARK); for (const k of [-0.3, 0, 0.3]) s.box(-U + 11.4, 2.8 + k, 1.6, 0.44, 0.26, 0.34, DARK);
  s.label("Cerberus", -U + 11, 2.8, 2.6);
  god(s, "Isis with the sistrum", -U + 7, -6.6, 3, 0, { pose: "draped", attribute: "patera", headgear: "diadem" }); god(s, "Harpocrates", -U + 7, 6.6, 2.2, 0, { pose: "athlete", attribute: "cornucopia-rudder" });
  god(s, "Anubis", 9.4, -w + 5.4, 2.2, 180, { pose: "standing", attribute: "serpent-staff" }, p.bronze); god(s, "Apis", 9.4, w - 5.4, 1.6, 180, { pose: "standing", attribute: "patera" }, p.bronze);
  s.altar(-U + 16, 0, 2, 1.4, 1.2); s.pool(-12, -4, -2, 2, p.granite, p.water, 0.5); s.label("Basin of Nile water", -8, 0, 1.8);
  gifts(s, -U + 11, 4, w - 1.4, 8);
  for (const u of [-14, -2]) for (const v of EACH) { s.bench(u, v * 6, 4, 0.6); s.brazier(u + 3, v * 6, 2); }
  for (const v of [-4.6, 4.6]) s.brazier(-U + 13, v, 2.4);
  return s.faces();
}

/** Aedes Quirini: Quirinus and Hora between the myrtle trees, the spear and the shields that fell from heaven, the
 *  bronze tablets of Numa and the seats of the college of twelve. */
export function quirinusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, u0 = -U * 0.68, u1 = U * 0.18, w = V * 0.62;
  cella(s, [u0, u1, w], { wall: p.stucco, floor: p.marble, band: p.giallo, door: 4, cols: 8, shaft: p.marble, order: "doric" });
  for (const e of EACH) for (const u of ROW(8, -U + 1.2, U * 0.5)) s.stub(u, e * (V - 1), 0.04, 0.6, 3, p.marble);
  for (const k of [0, 1]) s.box(u0 + 3 - k * 0.4, 0, 0.07 + k * 0.35, 4.4 - k * 0.8, 9 - k * 1.2, 0.35, k ? p.porphyry : p.marble);
  s.statue(u0 + 2.4, -1.8, { heightM: 3.4, pose: "armed", attribute: "spear", headgear: "helmet", body: p.bronze, accent: p.gilt, baseM: 0.77 }); s.label("Quirinus, the god Romulus", u0 + 2.4, -1.8, 5);
  s.statue(u0 + 2.4, 1.8, { heightM: 3, pose: "draped", headgear: "diadem", attribute: "sceptre", body: p.marble, baseM: 0.77 }); s.label("Hora Quirini, his wife", u0 + 2.4, 1.8, 4.6);
  for (const v of EACH) { s.box(u0 + 7, v * (w - 1.8), 0.07, 1.2, 1.2, 0.7, p.terra); s.box(u0 + 7, v * (w - 1.8), 0.77, 0.24, 0.24, 1.2, p.wood); s.disc(u0 + 7, v * (w - 1.8), 0.9, 2.6, "#4f7340", 10); s.box(u0 + 7, v * (w - 1.8), 1.8, 1.4, 1.4, 1.1, "#4f7340"); }
  s.label("Two myrtles, for the people and the fathers", u0 + 7, w - 1.8, 3.6);
  for (const u of ROW(6, u0 + 9.4, u1 - 5)) { s.box(u, -w + 0.55, 1.4, 0.9, 0.12, 1.3, p.bronze); s.box(u, -w + 0.62, 1.8, 0.34, 0.12, 0.5, p.gilt); s.box(u, w - 0.55, 1.2, 1.1, 0.1, 1.5, p.bronze); }
  s.label("Shields of the leaping priests", u0 + 12, -w + 1, 3.4); s.label("Bronze tablets of the rites", u0 + 12, w - 1, 3.4);
  s.altar(u0 + 9, 0, 1.8, 1.2, 1.15); for (const e of EACH) for (const u of ROW(3, u0 + 12, u1 - 4)) s.bench(u, e * 3.6, 2.4, 0.5);
  return s.faces();
}

type Small = "salus" | "flora" | "capitolium" | "sancus" | "fortuna";
/** One small temple: the cult figures on the bench, what lies round them, and the porch. */
export const quirinalTempleFixtures = (kind: Small) => (frame: PlaceFrame): FloorFixtures[] => {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, fortuna = kind === "fortuna", u0 = -U * (fortuna ? 0.68 : 0.9), u1 = U * 0.18, w = V * (fortuna ? 0.62 : 0.82), at = u0 + 1.9;
  const LOOK = {
    salus: { wall: p.stucco, floor: p.marble, band: p.giallo, door: 2.8, cols: 6, shaft: p.marble, order: "corinthian" },
    flora: { wall: p.plaster, floor: p.floor, band: p.giallo, door: 2.2, cols: 4, shaft: p.marble, order: "ionic" },
    capitolium: { wall: p.tufa, floor: p.coccio, band: p.trav, door: 2.4, cols: 4, shaft: p.stucco, order: "tuscan" },
    sancus: { wall: p.tufa, floor: p.trav, band: p.coccio, door: 2.2, cols: 4, shaft: p.trav, order: "tuscan" },
    fortuna: { wall: p.stucco, floor: p.marble, band: p.porphyry, door: 3, cols: 6, shaft: p.granite, order: "corinthian" },
  } as const;
  cella(s, [u0, u1, w], LOOK[kind]);
  s.box(at - 0.2, 0, 0.07, 2, Math.max(3, w * (kind === "sancus" ? 1.3 : 1.5)), 0.6, kind === "sancus" || kind === "capitolium" ? p.tufa : p.marble);
  const figure = (name: string, v: number, heightM: number, o: Partial<Parameters<Scene["statue"]>[2]>, body = p.marble): void => { s.statue(at - 0.2, v, { heightM, body, accent: p.gilt, baseM: 0.67, ...o }); s.label(name, at - 0.2, v, heightM + 1.4); };
  if (kind === "salus") {
    figure("Salus feeds her snake", 0, 2.6, { pose: "draped", attribute: "patera", headgear: "diadem" });
    // The painted walls of Fabius Pictor: battle scenes in long panels.
    for (const e of EACH) for (const [i, u] of ROW(5, u0 + 3, u1 - 2.4).entries()) { s.box(u, e * (w - 0.46), 1, 2.2, 0.08, 1.8, i % 2 ? "#7fa3ad" : p.giallo); s.box(u - 0.4, e * (w - 0.54), 1.1, 0.3, 0.08, 1.1, p.cloth); s.box(u + 0.4, e * (w - 0.54), 1.1, 0.34, 0.08, 0.9, p.bronze); }
    s.label("Old battle paintings of Fabius Pictor", u0 + 7, w - 1, 3.4); s.altar(u0 + 5.6, 0, 1.3, 0.9, 1.05); s.box(u1 - 3.4, w - 1.6, 0.07, 1.6, 0.8, 0.8, p.wood); s.box(u1 - 3.4, -w + 1.6, 0.07, 0.8, 0.8, 1, p.marble); s.box(u1 - 3.4, -w + 1.6, 1.07, 0.6, 0.6, 0.12, p.gilt);
  } else if (kind === "flora") {
    figure("Flora", 0, 2.1, { pose: "draped", headgear: "diadem" });
    for (const e of EACH) for (const [i, u] of ROW(5, u0 + 2.8, u1 - 2.8).entries()) { s.box(u, e * (w - 0.8), 0.07, 0.6, 0.6, 0.5, p.terra); s.box(u, e * (w - 0.8), 0.57, 0.8, 0.8, 0.7, "#4f7340"); s.box(u, e * (w - 0.8), 1.2, 0.5, 0.5, 0.2, (["#c9a13c", "#a8483a", "#d6a3b4"] as const)[i % 3]!); }
    s.label("Pots of flowers for the games of May", u0 + 4, w - 1, 2.4); s.altar(u0 + 4.4, 0, 1, 0.7, 0.95);
  } else if (kind === "capitolium") {
    for (const v of EACH) wallWithDoors(s, "u", v * w * 0.34, u0, u0 + 5.4, [], 0.4, 3.2, p.tufa);
    figure("Jupiter", 0, 2.5, { pose: "standing", attribute: "sceptre", headgear: "diadem" }, p.terra); figure("Juno", -w * 0.64, 2.2, { pose: "draped", attribute: "patera", headgear: "diadem" }, p.terra); figure("Minerva", w * 0.64, 2.2, { pose: "armed", attribute: "spear-shield", headgear: "helmet" }, p.terra);
    for (const v of [-0.64, 0, 0.64]) s.altar(u0 + 5, v * w, 1, 0.7, 0.95); gifts(s, u0 + 7.4, u1 - 4.4, w - 1, 2);
    s.label("Three rooms older than the great Capitol", u1 - 4, 0, 2.6);
  } else if (kind === "sancus") {
    figure("Semo Sancus, god of oaths", 0, 1.9, { pose: "standing", attribute: "bow" }, p.bronze);
    s.box(u0 + 2.4, w - 1.2, 0.07, 1.2, 0.5, 1.5, p.wood); s.box(u0 + 2.4, w - 1.4, 0.4, 1, 0.3, 1, "#a98f5e"); s.label("Treaty with Gabii on an ox-hide shield", u0 + 2.4, w - 1.2, 2.6);
    s.box(u0 + 2.4, -w + 1.1, 0.07, 0.6, 0.6, 0.8, p.wood); s.box(u0 + 2.4, -w + 1.1, 0.87, 0.16, 0.5, 0.7, p.straw); s.label("Distaff of queen Tanaquil", u0 + 2.4, -w + 1.1, 2.4);
    s.disc(u0 + 6, 0, 1.3, 0.12, "#8b7a5e", 16); s.altar(u0 + 4.2, 0, 0.9, 0.6, 0.9); s.label("Open sky over the place of oaths", u0 + 6, 0, 1.6);
  } else {
    figure("Fortuna Primigenia", 0, 3, { pose: "draped", attribute: "cornucopia-rudder", headgear: "modius" }, p.gilt); figure("Fortuna of the citizens", -w * 0.6, 2.2, { pose: "draped", attribute: "cornucopia-rudder", headgear: "diadem" }); figure("Fortuna of this day", w * 0.6, 2.2, { pose: "draped", attribute: "cornucopia-rudder", headgear: "diadem" });
    s.altar(u0 + 5.4, 0, 1.3, 0.9, 1.05); gifts(s, u0 + 4.6, u1 - 2.9, w - 0.9, 5); s.box(u1 - 3, 0, 0.07, 0.8, 0.8, 0.9, p.wood); for (const k of [-0.2, 0, 0.2]) s.box(u1 - 3 + k, 0, 0.97, 0.1, 0.4, 0.05, p.straw); s.label("Oak lots drawn for an answer", u1 - 3, 0, 2);
  }
  return s.faces();
};

/** Templum Gentis Flaviae: the round tomb hall of Vespasian, Titus and Domitian with urns in its niches. */
export function gensFlaviaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, r = Math.min(s.halfU, s.halfV), c = r * 0.64, door = 24;
  s.disc(0, 0, r - 0.2, 0.02, p.marble, 28); s.disc(0, 0, c - 0.6, 0.05, p.porphyry, 24); s.disc(0, 0, c * 0.62, 0.07, p.giallo, 24);
  curvedWall(s, 0, 0, c, door / 2, 360 - door / 2, 22, 0.9, 4, p.stucco);
  for (const deg of ROW(16, 0, 337.5)) { const a = (deg * Math.PI) / 180; if (deg > 15 && deg < 345) s.column(r * 0.88 * Math.cos(a), r * 0.88 * Math.sin(a), 0.02, 0.36, 4, "corinthian", p.marble, p.gilt); }
  const dead = [["Vespasian", 180, "armed", "sceptre", "diadem"], ["Titus", 128, "armed", "spear", "diadem"], ["Domitian, name cut away", 232, "orator", "scroll", "none"], ["Julia, daughter of Titus", 76, "draped", "patera", "diadem"], ["Flavia Domitilla", 284, "draped", "none", "diadem"]] as const;
  for (const [name, deg, pose, attribute, headgear] of dead) {
    const a = (deg * Math.PI) / 180, k = c - 1.9, side = a + 0.32;
    god(s, name, k * Math.cos(a), k * Math.sin(a), 2.4, deg + 180, { pose, attribute, headgear });
    s.box((c - 1.4) * Math.cos(side), (c - 1.4) * Math.sin(side), 0.05, 0.8, 0.8, 0.9, p.marble, side); s.box((c - 1.4) * Math.cos(side), (c - 1.4) * Math.sin(side), 0.95, 0.44, 0.44, 0.6, p.gilt, side);
  }
  s.altar(-1.8, 0, 1.5, 1.1, 1.1); for (const deg of [40, 152, 208, 320]) { const a = (deg * Math.PI) / 180; s.brazier((c - 2.6) * Math.cos(a), (c - 2.6) * Math.sin(a), 1.8); }
  s.label("Tomb of the Flavian emperors", 0, 0, 3);
  return s.faces();
}

/** Templum Solis: the court with its porticoes, wine jars of the free ration in store, and in the round temple the two
 *  gods that Aurelian brought from Palmyra. */
export function templumSolisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, d = 9, cu = U - d, cv = V - d;
  for (const e of EACH) { s.slab(-U + 0.4, U - 0.4, Math.min(e * cv, e * (V - 0.4)), Math.max(e * cv, e * (V - 0.4)), 0, p.marble, 0.05); s.slab(Math.min(e * cu, e * (U - 0.4)), Math.max(e * cu, e * (U - 0.4)), -cv, cv, 0, p.marble, 0.05); wallWithDoors(s, "u", e * (V - 0.5), -U + 0.5, U - 0.5, [], 0.9, 4, p.stucco); wallWithDoors(s, "v", e * (U - 0.5), -V + 0.5, V - 0.5, [[0, 7]], 0.9, 4, p.stucco); }
  for (const v of EACH) {
    for (const u of ROW(24, -cu, cu)) s.column(u, v * (cv + 0.6), 0.05, 0.46, 4.4, "corinthian", p.granite, p.marble);
    // The wine of the treasury lay in these porticoes, sold cheap to the people.
    for (const u of ROW(9, -cu + 4, cu - 4)) { for (const k of [0, 0.8, 1.6]) { s.jar(u + k, v * (V - 1.6), 0.34, 1.1); s.jar(u + k, v * (V - 2.4), 0.34, 1.1); } s.box(u + 3.4, v * (V - 2), 0.05, 1.8, 1.2, 1.2, p.wood); }
    for (const u of ROW(5, -cu + 8, cu - 8)) s.brazier(u, v * (cv + 2.6), 1.8);
  }
  for (const u of EACH) for (const v of ROW(12, -cv + 2, cv - 2)) if (Math.abs(v) > 4) s.column(u * (cu + 0.6), v, 0.05, 0.46, 4.4, "corinthian", p.granite, p.marble);
  // Round temple on its steps.
  for (const [k, r] of [[0, 21], [1, 19.6], [2, 18.2]] as const) s.disc(0, 0, r, 0.1 + k * 0.05, k % 2 ? p.trav : p.marble, 32);
  s.disc(0, 0, 9.4, 0.24, p.porphyry, 28); s.disc(0, 0, 6.4, 0.27, p.giallo, 28);
  curvedWall(s, 0, 0, 9.8, 10, 170, 12, 0.8, 4.2, p.stucco); curvedWall(s, 0, 0, 9.8, 190, 350, 12, 0.8, 4.2, p.stucco);
  for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; s.column(16 * Math.cos(a), 16 * Math.sin(a), 0.2, 0.6, 4.4, "corinthian", i % 3 ? p.marble : p.porphyry, p.gilt); }
  god(s, "Sol Invictus", 0, -5.8, 3.6, 90, { pose: "standing", attribute: "globe", headgear: "radiate" }, p.gilt); god(s, "Bel of Palmyra", 0, 6, 3.2, -90, { pose: "armed", attribute: "spear", headgear: "modius" }, p.bronze);
  s.altar(-2.4, -2.4, 1.4, 1, 1.1); s.stack(4.6, 5.2, 1.6, 0.9, 1, p.cloth, 5); s.label("Purple cloth from the king of Persia", 4.6, 5.2, 2.2);
  for (const a of [0.7, 2.44, 3.84, 5.58]) s.brazier(7.6 * Math.cos(a), 7.6 * Math.sin(a), 2);
  s.box(cu - 12, 0, 0, 3.4, 5, 1.5, p.marble); s.box(cu - 12, 0, 1.5, 1.4, 1.6, 0.16, p.flame);
  s.label("Wine of the treasury for the people", 0, V - 2, 2.6); s.label("Great altar of the Sun", cu - 12, 0, 3);
  return s.faces();
}

/** Aedes Veneris Erycinae: the marble throne with the birth of the goddess, doves, roses, a bronze mirror. */
export function venusErycinaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, r = Math.min(s.halfU, s.halfV), c = r * 0.64;
  s.disc(0, 0, r - 0.2, 0.02, p.marble, 28); s.disc(0, 0, c - 0.5, 0.05, p.giallo, 24); s.disc(0, 0, c * 0.5, 0.07, p.marble, 24);
  curvedWall(s, 0, 0, c, 16, 344, 20, 0.7, 3.9, p.stucco);
  for (const deg of ROW(14, 0, 334)) { const a = (deg * Math.PI) / 180; if (deg > 15 && deg < 345) s.column(r * 0.88 * Math.cos(a), r * 0.88 * Math.sin(a), 0.02, 0.32, 3.9, "corinthian", p.marble, p.gilt); }
  s.box(-c + 2.2, 0, 0.05, 2.4, 3.6, 0.5, p.marble); s.throne(-c + 2, 0, 2.8, 0, { body: p.marble, headgear: "diadem", pedestalH: 0.2, baseM: 0.55 }); s.label("Venus of Eryx", -c + 2, 0, 4.6);
  s.box(-1.2, -c + 2, 0.05, 1.4, 0.9, 0.5, p.marble); s.box(-1.2, -c + 1.6, 0.55, 1.5, 0.16, 1, p.marble); for (const k of EACH) s.box(-1.2 + k * 0.7, -c + 2, 0.55, 0.14, 0.9, 0.86, p.marble); s.label("Marble throne with the birth of Venus", -1.2, -c + 2, 2.4);
  for (const [i, deg] of [60, 100, 260, 300].entries()) { const a = (deg * Math.PI) / 180, u = (c - 1.1) * Math.cos(a), v = (c - 1.1) * Math.sin(a); if (deg !== 260) { s.box(u, v, 0.05, 0.6, 0.6, 0.6, p.terra); s.box(u, v, 0.65, 0.8, 0.8, 0.6, "#4f7340"); s.box(u, v, 1.2, 0.5, 0.5, 0.16, i % 2 ? "#c65f77" : "#e4c6cc"); } }
  s.altar(-0.6, 0.6, 1, 0.8, 1); for (const k of [-0.24, 0.1, 0.34]) s.box(-0.6 + k, 0.6, 1.06, 0.2, 0.12, 0.14, p.lime); s.label("Doves on the altar", -0.6, 0.6, 1.8);
  for (const v of EACH) s.brazier(1.8, v * (c - 2.2), 1.6);
  god(s, "Cupid with his bow", 0.6, c - 1.8, 1.3, -90, { pose: "athlete", attribute: "bow" });
  return s.faces();
}

/** The hall of Mithras: two benches, the painted cult picture, the torch bearers, the lion-headed Time, a ritual meal. */
export function mithraeumBarberiniFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, back = -U + 0.5;
  s.slab(-U + 0.4, U - 0.4, -V + 0.4, V - 0.4, 0, p.coccio, 0.04);
  for (const v of EACH) wallWithDoors(s, "u", v * (V - 0.4), -U + 0.4, U - 0.4, [], 0.7, 3.2, p.brick);
  wallWithDoors(s, "v", back, -V + 0.4, V - 0.4, [], 0.7, 3.4, p.brick); wallWithDoors(s, "v", U - 0.4, -V + 0.4, V - 0.4, [[0, 1.7]], 0.7, 3.2, p.brick); wallWithDoors(s, "v", 4.2, -V + 0.4, V - 0.4, [[0, 1.8]], 0.4, 3, p.stucco);
  for (const v of EACH) { s.box((back + 4) / 2 + 0.2, v * (V - 2), 0.04, 4.2 - back - 1, 2.6, 0.8, p.plaster); s.box((back + 4) / 2 + 0.2, v * (V - 2), 0.84, 4.2 - back - 1.2, 2.3, 0.12, p.cloth); for (const u of ROW(4, back + 2, 2.8)) { s.box(u, v * (V - 3.5), 0.04, 0.3, 0.3, 0.9, p.marble); s.box(u, v * (V - 3.5), 0.94, 0.16, 0.16, 0.14, p.flame); } }
  // The painting: the bull, the god over it, sun and moon, the ring of the zodiac above, small scenes down the sides.
  s.box(back + 0.4, 0, 0.6, 0.1, 4.6, 2.7, "#7fa3ad"); s.box(back + 0.48, 0.2, 0.9, 0.1, 2, 0.8, p.lime); s.box(back + 0.48, 1.1, 1.4, 0.1, 0.5, 0.5, p.lime); s.box(back + 0.54, -0.1, 1.4, 0.1, 0.6, 1, p.cloth); s.box(back + 0.54, -0.1, 2.4, 0.1, 0.34, 0.34, "#c99a7a"); s.box(back + 0.5, -0.9, 1.9, 0.08, 1.2, 0.5, p.cloth);
  for (const [k, c] of [[-1.7, p.gilt], [1.7, p.lime]] as const) s.box(back + 0.5, k, 2.7, 0.1, 0.4, 0.4, c);
  for (const v of EACH) for (const h of [0.7, 1.2, 1.7, 2.2]) s.box(back + 0.5, v * 2.1, h, 0.08, 0.5, 0.4, h % 1 > 0.5 ? p.giallo : p.cloth);
  s.label("Mithras kills the bull, painted on the wall", back + 0.6, 0, 3.8); s.altar(back + 2.4, 0, 0.8, 0.6, 0.9);
  for (const [name, v] of [["Cautes, torch up", 2.3], ["Cautopates, torch down", -2.3]] as const) { s.statue(back + 1.1, v, { heightM: 1.1, pose: "standing", attribute: "spear", body: p.marble, pedestalH: 0.6, pedestalStone: p.trav }); s.label(name, back + 1.1, v, 2.2); }
  s.statue(6.4, -V + 1.6, { heightM: 1.5, pose: "standing", attribute: "serpent-staff", body: p.marble, pedestalH: 0.6, pedestalStone: p.trav, yawDeg: 90 }); s.label("Lion-headed Time", 6.4, -V + 1.6, 2.6);
  s.box(6.4, V - 1.6, 0.04, 2, 0.8, 0.9, p.brick); s.box(6.4, V - 1.6, 0.94, 0.6, 0.4, 0.14, p.flame); s.jar(4.9, V - 1.4, 0.24, 0.8); s.jar(7.8, V - 1.4, 0.24, 0.8); s.label("Kitchen of the shared meal", 6.4, V - 1.6, 2);
  s.box(-1, 0, 0.04, 0.9, 0.6, 0.6, p.wood); s.box(-1, 0, 0.64, 0.3, 0.3, 0.12, p.straw);
  return s.faces();
}

/** The priests' dining room beside a sanctuary court: the porticoes of Quirinus and of the Flavians in plan. */
export const porticusFixtures = (kind: "quirinus" | "flavia" | "serapis") => (frame: PlaceFrame): FloorFixtures[] => {
  const s = openScene(frame, "east"), { p } = s, U = s.halfU, V = s.halfV, d = kind === "serapis" ? 6 : 7;
  for (const e of EACH) {
    s.slab(-U + 0.4, U - 0.4, Math.min(e * (V - d), e * (V - 0.4)), Math.max(e * (V - d), e * (V - 0.4)), 0, p.marble, 0.05); s.slab(Math.min(e * (U - d), e * (U - 0.4)), Math.max(e * (U - d), e * (U - 0.4)), -V + d, V - d, 0, p.marble, 0.05);
    for (const u of ROW(Math.round((2 * U) / 4), -U + d, U - d)) s.column(u, e * (V - d + 0.6), 0.05, 0.34, 4, "corinthian", kind === "serapis" ? p.granite : p.marble, p.marble);
    for (const u of ROW(6, -U + d + 3, U - d - 3)) { s.bench(u, e * (V - 1.6), 3.4, 0.6); s.brazier(u + 2.8, e * (V - 1.8), 1.7); }
  }
  stibadium(s, -U + 3.8, V - 3.6, 2.2, -45); s.label("Priests' dining couch", -U + 3.8, V - 3.6, 2.2);
  return s.faces();
};
