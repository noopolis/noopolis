// Cutaway interiors of the AD 320 Sessorium (pure CitySolids): the audience hall and the aula of the Sessorian Palace,
// the oval court of the Amphitheatrum Castrense, the baths of Helena and their cistern, the grave chamber of the baker
// Eurysaces and the painted rooms of the domus of Aufidia Cornelia Valentinilla.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { curvedWall, stibadium } from "./rome-esquiline-b-interiors.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";
import type { StandingStatueOptions } from "./ancient-statue-kit.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** A named marble figure on a pedestal, labelled over its head. */
export function god(s: Scene, name: string, u: number, v: number, heightM: number, yawDeg: number, o: Pick<StandingStatueOptions, "pose" | "attribute" | "headgear">, body = s.p.marble): void {
  s.statue(u, v, { heightM, body, accent: s.p.gilt, pedestalH: 0.9, pedestalStone: s.p.trav, yawDeg, ...o });
  s.label(name, u, v, heightM + 1.4);
}

/** A cushioned couch, `turn` radians, 2.1 m long. */
export function couch(s: Scene, u: number, v: number, turn = 0): void {
  s.box(u, v, 0.1, 2.1, 0.95, 0.4, s.p.wood, turn); s.box(u, v, 0.5, 2, 0.88, 0.14, s.p.cloth, turn);
  s.box(u - Math.cos(turn) * 0.82, v - Math.sin(turn) * 0.82, 0.64, 0.32, 0.8, 0.2, s.p.gilt, turn);
}

/** A round three-legged table with cups and a jug. */
export function roundTable(s: Scene, u: number, v: number, r = 0.55): void {
  s.box(u, v, 0, 0.22, 0.22, 0.58, s.p.bronze); s.disc(u, v, r, 0.6, s.p.giallo, 14); s.box(u + r * 0.4, v, 0.6, 0.14, 0.14, 0.24, s.p.gilt); s.box(u - r * 0.3, v + r * 0.3, 0.6, 0.12, 0.12, 0.1, s.p.gilt);
}

/** The apsed audience hall: Helena's throne on a stepped dais, Venus and Cupid, columns, clerks and waiting benches. */
export function sessorianHallFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV, u1 = hu - 7.1;
  s.slab(-hu + 0.9, u1, -hv + 2.2, hv - 2.2, 0, p.marble, 0.05);
  s.slab(-hu + 2.5, u1 - 1, -4.6, 4.6, 0.05, p.giallo, 0.03);
  for (const u of ROW(6, -hu + 5, u1 - 5)) s.slab(u - 1.1, u + 1.1, -1.1, 1.1, 0.08, p.porphyry, 0.03);
  for (const side of [-1, 1] as const) {
    s.wall(-hu + 0.8, side * (hv - 2), u1, side * (hv - 2), 0.4, 3.6, p.marble);
    for (const u of ROW(7, -hu + 4, u1 - 2)) s.column(u, side * 6.2, 0.05, 0.42, 4.4, "corinthian", p.granite, p.marble);
    for (const u of ROW(4, -hu + 6.5, u1 - 6)) { s.bench(u, side * (hv - 2.6), 4, 0.6, 0.46); s.brazier(u + 2.7, side * 5, 1.5); }
    s.box(u1 - 2, side * 4.6, 0, 1.8, 0.8, 0.76, p.wood); s.box(u1 - 2, side * 4.6, 0.76, 0.5, 0.36, 0.06, p.lime); s.bench(u1 - 2, side * 5.4, 1.4, 0.4);
  }
  curvedWall(s, u1, 0, 6.6, -88, 88, 12, 0.3, 3.8, p.porphyry);
  s.disc(u1, 0, 6.3, 0.03, p.marble, 24);
  for (const [k, w] of [[0, 6.4], [1, 5.2], [2, 4]] as const) s.box(u1 + 2.4 + k * 0.35, 0, 0.04 + k * 0.22, 4.4 - k * 0.7, w, 0.22, k % 2 ? p.porphyry : p.marble);
  s.throne(u1 + 3.4, 0, 2.6, 180, { body: p.marble, headgear: "diadem", pedestalH: 0.2, baseM: 0.7 });
  s.label("Audience throne of Helena in the apse", u1 + 3.4, 0, 4);
  for (const v of [-1, 1]) { s.box(u1 + 0.4, v * 4.7, 0, 0.3, 1.3, 3.6, p.cloth); s.brazier(u1 + 1.8, v * 4, 1.8); }
  god(s, "Venus Felix with Cupid", u1 - 1, -hv + 3.6, 2.2, 90, { pose: "draped", headgear: "diadem" });
  s.statue(u1 - 2, -hv + 3.5, { heightM: 1, pose: "athlete", body: p.marble, pedestalH: 0.5, pedestalStone: p.trav, yawDeg: 90 });
  god(s, "Sol", u1 - 1, hv - 3.6, 2.2, -90, { pose: "standing", attribute: "globe", headgear: "radiate" }, p.bronze);
  god(s, "Roma", -hu + 2.4, -4.8, 2.2, 0, { pose: "armed", attribute: "spear-shield", headgear: "helmet" });
  god(s, "Victoria", -hu + 2.4, 4.8, 2.2, 0, { pose: "draped", attribute: "patera", headgear: "diadem" }, p.gilt);
  s.label("Clerks at the petition tables", u1 - 2, 4.6, 1.8);
  return s.faces();
}

/** The great aula: two rows of piers, side bays with curtains, a judgement platform, wardrobe chests and lamps. */
export function sessorianAulaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV, u0 = -hu + 5;
  s.slab(u0, hu - 0.8, -hv + 1.6, hv - 1.6, 0, p.marble, 0.05);
  for (const u of ROW(9, u0 + 4, hu - 5)) for (const v of [-4, 0, 4]) s.slab(u - 1.5, u + 1.5, v - 1.5, v + 1.5, 0.05, (Math.round(u) + v) % 2 ? p.porphyry : p.giallo, 0.03);
  for (const side of [-1, 1] as const) {
    s.wall(u0, side * (hv - 1.3), hu - 0.8, side * (hv - 1.3), 0.4, 3.6, p.stucco);
    ROW(6, u0 + 0.8, hu - 1.6).forEach((u, i, all) => {
      s.box(u, side * 7.4, 0, 1.6, 1.3, 4.2, p.brick); s.box(u, side * 6.7, 0, 1.3, 0.12, 4, p.marble);
      const next = all[i + 1];
      if (next === undefined) return;
      const mid = (u + next) / 2;
      s.box(u + 1.6, side * 7.6, 0, 1.2, 0.14, 3.2, p.cloth); s.box(next - 1.6, side * 7.6, 0, 1.2, 0.14, 3.2, p.cloth);
      if (i % 2) { s.stack(mid - 2, side * (hv - 2.3), 1.6, 0.8, 0.8, p.wood, 2); s.rack(mid + 1.6, side * (hv - 2), 3); s.bench(mid, side * 9.2, 3.4, 0.5); }
      else { couch(s, mid - 1.8, side * (hv - 2.6)); couch(s, mid + 1.8, side * (hv - 2.6)); roundTable(s, mid, side * 9.4); }
      s.brazier(mid, side * 6, 1.6);
    });
  }
  for (const k of [0, 1, 2]) s.box(hu - 5 + k * 0.4, 0, 0.04 + k * 0.24, 7 - k * 0.8, 9 - k * 1.2, 0.24, k % 2 ? p.porphyry : p.marble);
  s.throne(hu - 4, 0, 2.8, 180, { body: p.gilt, headgear: "diadem", pedestalH: 0.3, baseM: 0.76 });
  s.label("Seat of the emperor Constantine", hu - 4, 0, 4.4);
  for (const [name, v, pose, attribute, headgear] of [["Jupiter", -5.6, "standing", "sceptre", "diadem"], ["Hercules", 5.6, "athlete", "none", "none"]] as const) god(s, name, hu - 3.4, v, 2.4, 180, { pose, attribute, headgear });
  for (const [name, v, pose, attribute, headgear] of [["Mars", -9, "armed", "spear-shield", "helmet"], ["Apollo", 9, "draped", "lyre", "diadem"]] as const) god(s, name, u0 + 2, v, 2.1, 0, { pose, attribute, headgear });
  for (const v of ROW(6, -hv + 2, hv - 2)) s.column(-hu + 0.8, v, 0, 0.42, 4.4, "corinthian", p.granite, p.marble);
  s.slab(-hu + 0.4, u0 - 0.4, -hv + 1.2, hv - 1.2, 0, p.trav, 0.04);
  s.label("Porch of the aula", -hu + 2.5, 0, 2.4);
  s.label("Side bays with couches and robe chests", u0 + 8, hv - 3, 2);
  return s.faces();
}

/** Amphitheatrum Castrense: sand with training posts, podium, stepped seats, the imperial box, beast cages and stores. */
export function castrenseFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, a = s.halfU, c = s.halfV;
  const oval = (inset: number, i: number, n = 36): [number, number] => { const t = ((i + 0.5) * 2 * Math.PI) / n; return [(a - inset) * Math.cos(t), (c - inset) * Math.sin(t)]; };
  const ring = (inset: number, thick: number, high: number, color: Scene["p"]["marble"], skip?: (i: number) => boolean): void => {
    for (let i = 0; i < 36; i++) { if (skip?.(i)) continue; const [u0, v0] = oval(inset, i), [u1, v1] = oval(inset, i + 1); s.wall(u0, v0, u1, v1, thick, high, color); }
  };
  const gate = (i: number): boolean => i % 18 === 17 || i % 18 === 0 || i % 18 === 16;
  for (let k = 0; k < 24; k++) { const u = -a + 19 + ((k + 0.5) * (2 * a - 38)) / 24, w = (c - 19) * Math.sqrt(Math.max(0, 1 - (u / (a - 19)) ** 2)); s.slab(u - (a - 19) / 24, u + (a - 19) / 24, -w, w, 0.02, "#d8c08c", 0.04); }
  ring(18.6, 0.6, 2.2, p.marble, gate);
  [2.4, 2.8, 3.2, 3.6, 4, 4.3].forEach((h, k) => ring(17.4 - k * 1.5, 1.5, h, k % 2 ? p.trav : p.marble, gate));
  ring(7.4, 0.8, 4.5, p.brick, gate);
  // Radial walls of the ground ring: stairs, animal pens with bars, stores and guard rooms by turns.
  for (let i = 0; i < 36; i++) {
    if (gate(i) || gate((i + 35) % 36)) continue;
    const [u0, v0] = oval(1.6, i), [u1, v1] = oval(7, i), [um, vm] = oval(4.2, i + 0.5), turn = Math.atan2(v1 - v0, u1 - u0);
    s.wall(u0, v0, u1, v1, 0.7, 3.8, p.brick);
    if (i % 3 === 0) for (const k of [-1, -0.5, 0, 0.5, 1]) { const [bu, bv] = oval(6.4, i + 0.5 + k * 0.32); s.box(bu, bv, 0, 0.09, 0.09, 2.2, p.iron); }
    if (i % 3 === 0) s.box(um, vm, 0, 1.6, 1.2, 0.3, p.straw, turn);
    if (i % 3 === 1) { s.rack(um, vm, 2.4, turn); s.stack(um - Math.sin(turn) * 0.7, vm + Math.cos(turn) * 0.7, 0.9, 0.7, 0.9, p.wood, 2, turn); }
    if (i % 3 === 2) { s.bench(um, vm, 2, 0.45, 0.46, turn); s.brazier(um - Math.sin(turn) * 1.1, vm + Math.cos(turn) * 1.1, 1.3); }
  }
  for (const u of [-14, -7, 0, 7, 14]) for (const v of [-5, 5]) { s.box(u, v, 0, 0.24, 0.24, 1.9, p.wood); s.box(u, v, 1.2, 0.9, 0.12, 0.12, p.wood); }
  s.altar(0, 0, 1.4, 1, 1.1);
  for (const e of [-1, 1] as const) { s.slab(e * (a - 17), e * (a - 1), -2.2, 2.2, 0.02, p.trav, 0.05); s.box(e * (a - 18.4), 0, 0, 0.14, 3.4, 2.6, p.wood); for (const v of [-2.6, 2.6]) s.brazier(e * (a - 19.6), v, 1.6); }
  s.box(0, c - 14, 2.4, 10, 6.4, 1.7, p.marble);
  s.throne(0, c - 13.4, 1.9, -90, { body: p.wood, pedestalH: 0.2, baseM: 4.1 });
  for (const u of [-4.4, 4.4]) { s.column(u, c - 16.4, 4.1, 0.22, 2.4, "corinthian", p.porphyry, p.gilt); s.box(u * 0.55, c - 12.4, 4.1, 2, 0.8, 0.4, p.wood); s.box(u * 0.55, c - 12.4, 4.5, 1.9, 0.7, 0.14, p.cloth); }
  god(s, "Mars", a - 20.4, 4.7, 2.1, 180, { pose: "armed", attribute: "spear-shield", headgear: "helmet" });
  god(s, "Diana", a - 20.4, -4.7, 2.1, 180, { pose: "draped", attribute: "bow" });
  god(s, "Nemesis", -a + 20.4, 4.7, 2.1, 0, { pose: "draped", attribute: "sceptre", headgear: "diadem" });
  god(s, "Hercules", -a + 20.4, -4.7, 2.1, 0, { pose: "athlete" });
  s.label("Sand of the court amphitheatre with fighting posts", 0, 0, 2.4);
  s.label("Imperial box", 0, c - 14, 7);
  s.label("Beast pens under the seats", ...oval(4.2, 5), 2.6);
  return s.faces();
}

/** Baths of Helena: changing room, cold hall with two pools, warm rooms on hypocaust piers, round hot room, court. */
export function thermaeHelenianaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu + 0.6, hu - 0.6, -hv + 0.6, hv - 0.6, 0, p.floor, 0.04);
  s.slab(-hu + 16.6, hu - 7.6, -hv + 7.6, hv - 17.6, 0.04, p.giallo, 0.03);
  for (const [u0, v0, u1, v1] of [[-hu + 9, -hv + 7, hu, -hv + 7], [hu - 7, -hv + 7, hu - 7, hv], [-hu + 16, -hv + 7, -hu + 16, hv - 13], [-hu + 9, -hv, -hu + 9, -12.4], [-hu + 9, 5.6, -hu + 9, hv - 13], [-4, hv - 6, hu - 7, hv - 6], [-hu + 9, hv - 13, -4, hv - 13]] as const) s.wall(u0, v0, u1, v1, 0.9, 3.8, p.brick);
  // Cold hall: eight columns, two plunge pools, the great basin.
  for (const u of ROW(4, -hu + 19, hu - 10)) for (const v of [-hv + 9, hv - 19]) s.column(u, v, 0.05, 0.5, 4.4, "corinthian", p.granite, p.marble);
  s.pool(-hu + 18, -hu + 25, -hv + 10.4, hv - 20.6, p.marble, p.water, 0.8);
  s.pool(hu - 15, hu - 9, -hv + 10.4, hv - 20.6, p.marble, p.water, 0.8);
  s.box(4, -5, 0, 0.8, 0.8, 1, p.porphyry); s.disc(4, -5, 2, 1.02, p.porphyry, 20); s.disc(4, -5, 1.7, 1.06, p.water, 20);
  s.label("Cold hall with two plunge pools", 4, -5, 2.6);
  // Warm range and round hot room: tubs, the labrum, open floor over the pillars of the hypocaust.
  for (const v of ROW(3, -hv + 11, hv - 18)) { s.pool(-hu + 10.2, -hu + 14.6, v - 1.5, v + 1.5, p.marble, p.water, 0.6); s.brazier(-hu + 15.2, v + 2.4, 1.3); }
  s.disc(-hu + 8.6, -3.5, 7.6, 0.05, p.porphyry, 24);
  curvedWall(s, -hu + 8.6, -3.5, 7.8, 60, 300, 14, 0.5, 3.6, p.marble);
  for (const deg of [120, 180, 240]) { const u = -hu + 8.6 + 5.2 * Math.cos(rad(deg)), v = -3.5 + 5.2 * Math.sin(rad(deg)); s.pool(u - 1.6, u + 1.6, v - 1.3, v + 1.3, p.giallo, p.water, 0.7); }
  s.box(-hu + 9.4, -3.5, 0, 0.7, 0.7, 0.9, p.marble); s.disc(-hu + 9.4, -3.5, 1.3, 0.92, p.marble, 18); s.disc(-hu + 9.4, -3.5, 1.1, 0.95, p.water, 18);
  for (const u of ROW(6, -hu + 10.6, -hu + 14.8)) for (const v of ROW(3, hv - 16.4, hv - 14.2)) s.box(u, v, 0, 0.34, 0.34, 0.7, p.terra);
  s.label("Round hot room: tubs and the labrum", -hu + 8.6, -3.5, 2.8);
  s.label("Hypocaust pillars under a lifted floor", -hu + 12.6, hv - 15.4, 1.5);
  for (const v of [-13, 7]) { s.box(-hu + 4.4, v, 0, 3, 3, 1.6, p.brick); s.box(-hu + 6, v, 0.2, 0.3, 1.1, 0.9, p.flame); s.stack(-hu + 2, v + 3.4, 2, 1, 1.4, p.wood, 5); }
  s.label("Stoke holes and wood stacks", -hu + 4.4, 7, 2.6);
  // Changing rooms, oil room, court.
  for (const u of ROW(7, -hu + 12, hu - 9)) { s.bench(u, -hv + 4.6, 3.4, 0.6, 0.46); s.rack(u, -hv + 1.3, 3.4); }
  s.label("Changing room: benches and clothes shelves", 0, -hv + 3.4, 2.6);
  for (const v of ROW(7, -hv + 9, hv - 3)) { s.jar(hu - 1.4, v, 0.34, 1.1); s.box(hu - 4, v, 0, 2, 0.8, 0.7, p.marble); }
  s.label("Oil and massage room", hu - 4, 0, 2.2);
  s.slab(-3, hu - 8, hv - 12.6, hv - 7, 0.04, "#d8c08c", 0.04);
  for (const u of ROW(7, -2.6, hu - 8.6)) s.column(u, hv - 13.6, 0.04, 0.3, 4, "corinthian", p.granite, p.marble);
  for (const u of ROW(4, 0, hu - 11)) { s.bench(u, hv - 2, 3, 0.5, 0.46); s.brazier(u + 2.1, hv - 3, 1.4); }
  god(s, "Aesculapius", -hu + 26.6, -hv + 9, 2.2, 0, { pose: "draped", attribute: "serpent-staff" });
  god(s, "Hygieia", hu - 16.6, -hv + 9, 2.1, 180, { pose: "draped", attribute: "patera" });
  god(s, "Venus", 4, hv - 19.4, 2, -90, { pose: "draped", headgear: "diadem" });
  god(s, "Athlete with a strigil", 8.5, hv - 9.8, 2.1, 90, { pose: "athlete" });
  god(s, "Helena Augusta, patron of the baths", -4, -hv + 9, 2.2, 90, { pose: "draped", headgear: "diadem", attribute: "sceptre" });
  return s.faces();
}

/** The twelve-chamber cistern: two rows of six vaulted tanks, staggered openings, the inlet and the sluices to the baths.
 *  The two tanks beside the keeper stand low, so that the way between them is seen. */
export function helenaCisternFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV, bay = (2 * hu - 1.6) / 6;
  s.slab(-hu + 0.4, hu - 0.4, -hv + 0.4, hv - 0.4, 0, p.coccio, 0.06);
  for (const v of [-1, 1]) s.wall(-hu + 0.5, v * (hv - 0.5), hu - 0.5, v * (hv - 0.5), 0.9, 4, p.brick);
  for (let i = 0; i <= 6; i++) {
    const u = -hu + 0.8 + i * bay, at = i === 3 ? 5.9 : i % 2 ? 3.4 : -3.4;
    if (i === 0 || i === 6) { s.wall(u, -hv + 0.6, u, hv - 0.6, 0.8, 4, p.brick); continue; }
    for (const [v0, v1] of [[-hv + 0.6, at - 1], [at + 1, hv - 0.6]] as const) s.wall(u, v0, u, v1, 0.7, 3.8, p.coccio);
    s.box(u, at, 2.7, 0.74, 2, 1.1, p.brick);
  }
  for (let i = 0; i < 6; i++) {
    const u = -hu + 0.8 + (i + 0.5) * bay;
    s.wall(u - bay / 2 + 0.4, 0, u - 0.8, 0, 0.7, 3.8, p.coccio); s.wall(u + 0.8, 0, u + bay / 2 - 0.4, 0, 0.7, 3.8, p.coccio);
    for (const v of [-1, 1]) { s.pool(u - bay / 2 + 0.5, u + bay / 2 - 0.5, v * 0.5, v * (hv - 1.1), p.coccio, p.water, v > 0 && (i === 2 || i === 3) ? 0.5 : 1.3); s.box(u, v * (hv - 1.2), 1.4, 0.5, 0.2, 1.2, p.bronze); }
  }
  s.box(hu - 1.4, 0, 1.6, 1.8, 1.2, 1.6, p.trav); s.box(hu - 2.2, 0, 1.6, 0.2, 0.9, 1.5, p.water);
  for (const end of [-1, 1]) s.brazier(end * (hu - 0.8 - bay / 2) + 0.5, 0, 1.4); // In the passages between the end tanks.
  s.label("Inlet from the aqueduct branch", hu - 1.6, 0, 3.8);
  s.label("Twelve vaulted chambers in waterproof mortar", 0, 3, 4.4);
  return s.faces();
}

/** Tomb of Eurysaces: the small grave chamber with the couple's biers, the bread-basket urn, offerings and bakery tools. */
export function tombEurysacesFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, w = 3.6, d = 2.7;
  s.slab(-w, w, -d, d, 0, p.trav, 0.04);
  for (const v of [-1, 1]) { s.wall(-w, v * d, w, v * d, 1.1, 3.4, p.tufa); s.wall(v * w, -d, v * w, d, 1.1, 3.4, p.tufa); }
  for (const [v, name] of [[0.45, "Bier of Eurysaces"], [1.55, "Bier of Atistia"]] as const) {
    s.box(0.2, v, 0.04, 2.3, 0.95, 0.75, p.marble); s.box(0.2, v, 0.79, 2.4, 1.02, 0.2, p.trav); s.box(0.2, v, 0.99, 1.8, 0.6, 0.16, p.cloth);
    s.label(name, 0.2, v, 1.9);
  }
  s.box(2.2, 0, 0.04, 0.8, 0.8, 0.7, p.trav); s.box(2.2, 0, 0.74, 0.7, 0.7, 0.5, p.straw);
  s.label("Bread-basket urn: 'in hoc panario'", 2.2, 0, 1.9);
  s.altar(-1.9, 0, 0.7, 0.6, 0.8); s.brazier(-2.7, -1, 1.1); s.brazier(-2.7, 1, 1.1);
  for (const [u, v] of [[-2.7, 1.8], [-2.3, 1.8], [-2.7, -1.8], [2.7, -1.8], [2.7, 1.8]] as const) s.jar(u, v, 0.16, 0.5);
  // The trade in small on the shelf: mill, kneading trough, loaves, oven and scales, as in the frieze outside.
  for (const h of [0.7, 1.5]) s.box(0, -1.99, h, 4, 0.3, 0.06, p.wood);
  s.box(-1.4, -1.99, 0.76, 0.5, 0.26, 0.5, p.granite); s.box(-0.5, -1.99, 0.76, 0.8, 0.26, 0.4, p.wood); s.box(0.6, -1.99, 0.76, 0.6, 0.26, 0.55, p.terra);
  for (const u of [-1.2, -0.9, -0.6, 0.4, 0.7, 1]) s.box(u, -1.99, 1.56, 0.2, 0.2, 0.1, p.straw);
  // The travertine plinth and the measures that ring the tomb.
  for (const v of [-1, 1]) for (const u of ROW(5, -3.6, 3.6)) s.stub(u, v * 3.76, 0.04, 0.5, 2.6, p.trav);
  s.statue(4.75, 0, { heightM: 1.8, pose: "orator", body: p.marble, pedestalH: 0.4, pedestalStone: p.trav });
  s.label("Portrait of the baker on the east front", 4.75, 0, 3);
  return s.faces();
}

/** Domus of Aufidia: vestibule, painted reception room, dining room, bedrooms and kitchen round the small court. */
export function domusAufidiaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV, x = 2.6, y = 2.4;
  s.slab(-hu + 0.4, hu - 0.4, -hv + 0.4, hv - 0.4, 0, p.floor, 0.04);
  for (const [u0, v0, u1, v1] of [[-hu + 0.4, -y, -1, -y], [1, -y, hu - 0.4, -y], [-hu + 0.4, y, -0.9, y], [0.9, y, hu - 0.4, y], [-x, -y, -x, -0.7], [-x, 0.7, -x, y], [x, -y, x, -0.7], [x, 0.7, x, y], [-1.7, y, -1.7, hv - 0.4], [1.7, y, 1.7, hv - 0.4], [1.4, -hv + 0.4, 1.4, -y]] as const) s.wall(u0, v0, u1, v1, 0.3, 3, p.stucco);
  // Painted walls: red and yellow panels on a dark socle.
  for (const v of [-1, 1]) ROW(8, -hu + 1.2, hu - 1.2).forEach((u, i) => { if (v > 0 && Math.abs(u) < 1.4) return; s.box(u, v * (hv - 0.46), 0.05, 1.8, 0.08, 0.6, p.granite); s.box(u, v * (hv - 0.46), 0.7, 1.6, 0.1, 1.9, i % 2 ? p.cloth : p.giallo); });
  for (const u of [-1, 1]) ROW(6, -hv + 1.2, hv - 1.2).forEach((v, i) => { s.box(u * (hu - 0.46), v, 0.05, 0.08, 1.8, 0.6, p.granite); s.box(u * (hu - 0.46), v, 0.7, 0.1, 1.6, 1.9, i % 2 ? p.giallo : p.cloth); });
  s.pool(-1.1, 1.1, -0.9, 0.9, p.marble, p.water, 0.35);
  for (const u of [-1, 1]) for (const v of [-1, 1]) s.column(u * 2.1, v * 1.9, 0.04, 0.2, 2.9, "tuscan", p.trav, p.marble);
  s.label("Court with its fountain", 0, 0, 1.6);
  stibadium(s, -hu + 3.9, -hv + 2.9, 1.9, 0); s.label("Dining room", -hu + 3.9, -hv + 2.9, 1.8);
  couch(s, 3.4, -hv + 1.4); couch(s, 6, -hv + 1.4); roundTable(s, 4.7, -hv + 2.7); s.box(hu - 1.1, -hv + 3, 0, 0.6, 1.4, 1.1, p.wood); s.label("Reception room with painted panels", 4.7, -hv + 2.7, 2);
  for (const [u, v, turn] of [[-hu + 1.8, 0, Math.PI / 2], [hu - 1.8, 0.2, Math.PI / 2]] as const) { couch(s, u, v, turn); s.box(u, v + 1.7, 0, 1, 0.5, 0.6, p.wood); s.brazier(u + 1, v - 1.4, 1); }
  s.label("Bedroom", hu - 1.8, 0.2, 1.8);
  s.box(-hu + 2.6, hv - 1.2, 0, 3, 0.9, 0.9, p.brick); s.box(-hu + 2.2, hv - 1.2, 0.9, 0.5, 0.4, 0.12, p.flame); s.jar(-hu + 4.6, hv - 1.2, 0.26, 0.9); s.jar(-hu + 5.2, hv - 1.2, 0.26, 0.9); s.box(-hu + 3, y + 1.5, 0, 1.6, 0.8, 0.8, p.wood);
  s.label("Kitchen hearth and stores", -hu + 2.6, hv - 1.2, 1.9);
  s.rack(5, hv - 1, 3.4); s.box(4.4, y + 1.6, 0, 1.5, 0.8, 0.76, p.wood); s.bench(4.4, y + 2.4, 1.2, 0.4); s.label("Study with book rolls", 5, hv - 1.4, 2.2);
  s.box(1.3, y + 0.6, 0, 0.5, 0.5, 0.9, p.marble); s.brazier(-1.1, y + 0.8, 1); s.brazier(2, -y - 1, 1.1); s.brazier(-2, -y - 1, 1.1);
  for (const [name, back, pose, attribute] of [["Lar", 0.9, "standing", "patera"], ["Fortuna", 1.6, "draped", "cornucopia-rudder"]] as const) { s.statue(0.95, -y - back, { heightM: 0.8, pose, attribute, body: p.bronze, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, yawDeg: 180 }); s.label(name, 0.95, -y - back, 2.3); }
  return s.faces();
}
