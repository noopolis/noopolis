// Cutaway interiors of the AD 320 Esquiline plateau (pure CitySolids): the domed banquet hall of the Horti Liciniani
// with its gods in the niches, the stalls of the market of Livia, the water chambers of the great fountain of Severus
// Alexander and the stepped garden hall of Maecenas.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";
import type { StandingStatueOptions } from "./ancient-statue-kit.ts";

const rad = (deg: number): number => (deg * Math.PI) / 180;
const polar = (r: number, deg: number, cu = 0, cv = 0): [number, number] => [cu + r * Math.cos(rad(deg)), cv + r * Math.sin(rad(deg))];

/** A curved wall as short straight runs, from `a0` to `a1` degrees about (cu, cv). */
export function curvedWall(s: Scene, cu: number, cv: number, r: number, a0: number, a1: number, steps: number, thick: number, height: number, color: Scene["p"]["marble"], h = 0): void {
  for (let i = 0; i < steps; i++) {
    const [u0, v0] = polar(r, a0 + ((a1 - a0) * i) / steps, cu, cv), [u1, v1] = polar(r, a0 + ((a1 - a0) * (i + 1)) / steps, cu, cv);
    s.wall(u0, v0, u1, v1, thick, height, color, h);
  }
}

/** A stibadium: a semicircular dining couch with cushions round a D-shaped marble table, open toward `faceDeg`. */
export function stibadium(s: Scene, cu: number, cv: number, r: number, faceDeg: number): void {
  const { p } = s, back = faceDeg + 180;
  curvedWall(s, cu, cv, r, back - 100, back + 100, 10, 1.3, 0.42, p.marble);
  curvedWall(s, cu, cv, r, back - 96, back + 96, 10, 1.15, 0.16, p.cloth, 0.42);
  curvedWall(s, cu, cv, r - 0.42, back - 92, back + 92, 10, 0.3, 0.16, p.gilt, 0.58);
  s.box(cu, cv, 0, 0.5, 0.5, 0.62, p.porphyry);
  s.disc(cu, cv, Math.max(0.7, r - 1.5), 0.68, p.giallo, 16);
  for (const [deg, w] of [[0, 0.3], [120, 0.22], [240, 0.26]] as const) {
    const [u, v] = polar(Math.max(0.35, r - 2), deg, cu, cv);
    s.box(u, v, 0.7, w, w, 0.1, p.gilt);
  }
}

type God = readonly [deg: number, name: string, o: Pick<StandingStatueOptions, "pose" | "attribute" | "headgear">];
/** The gods whose statues were dug up in and round the hall (Ficoroni, Lanciani): one to each niche. */
const GARDEN_GODS: readonly God[] = [
  [270, "Minerva", { pose: "armed", attribute: "spear-shield", headgear: "helmet" }], [234, "Aesculapius", { pose: "draped", attribute: "serpent-staff" }],
  [306, "Pomona", { pose: "draped", attribute: "cornucopia-rudder", headgear: "diadem" }], [54, "Hercules", { pose: "athlete" }], [126, "Adonis", { pose: "standing", attribute: "spear" }],
];

/** The hall of the Horti Liciniani: decagon with nine niches, coloured marble floor, round basin, two couch exedrae. */
export function minervaMedicaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s;
  s.disc(0, 0, 13.2, 0.02, p.marble, 10);
  s.disc(0, 0, 11.4, 0.05, p.porphyry, 30);
  s.disc(0, 0, 10.6, 0.07, p.giallo, 30);
  for (let i = 0; i < 10; i++) { const [u, v] = polar(8.2, 18 + 36 * i); s.disc(u, v, 1.5, 0.09, i % 2 ? p.porphyry : p.granite, 14); }
  // The ten brick piers in their marble lining, a porphyry column at each side of the wide openings.
  for (let i = 0; i < 10; i++) {
    const deg = 36 * i, [u, v] = polar(12.9, deg);
    s.box(u, v, 0, 2, 2.6, 4.4, p.brick, rad(deg));
    const [iu, iv] = polar(11.8, deg);
    s.box(iu, iv, 0, 0.16, 2.2, 4.2, i % 2 ? p.giallo : p.marble, rad(deg));
    for (const side of [-1, 1] as const) {
      const [cu, cv] = polar(12.1, deg + side * 7.6);
      s.column(cu, cv, 0.02, 0.26, 4.3, "corinthian", i % 2 ? p.granite : p.porphyry, p.marble);
    }
  }
  // The niches: curved marble dado, a god on a pedestal in each, facing the middle.
  for (const [deg, name, o] of GARDEN_GODS) {
    const [cu, cv] = polar(13.3, deg), [gu, gv] = polar(deg === 270 ? 14.9 : 14.6, deg);
    curvedWall(s, cu, cv, deg === 270 ? 3 : 2.75, deg - 78, deg + 78, 6, 0.25, 3.6, p.marble);
    s.disc(cu, cv, 2.6, 0.04, p.granite, 16);
    s.statue(gu, gv, { heightM: deg === 270 ? 2.6 : 2.2, body: p.marble, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.trav, baseM: 0.05, yawDeg: deg + 180, ...o });
    s.label(name, gu, gv, 4);
  }
  // The exedrae on the long axis: niched wall, two more gods each, a curved dining couch, lamps.
  for (const side of [0, 180] as const) {
    const u = side ? -1 : 1;
    curvedWall(s, u * 15.6, 0, 9.5, side - 74, side + 74, 12, 0.3, 3.8, p.marble);
    s.disc(u * 17.6, 0, 6.8, 0.03, p.coccio, 24);
    stibadium(s, u * 18.4, 0, 3.6, side + 180);
    for (const v of [-1, 1] as const) {
      const [gu, gv] = polar(8.2, side + v * 48, u * 15.6, 0);
      const god = side ? (v < 0 ? "Antinous" : "Faunus") : v < 0 ? "Venus" : "Bacchus";
      s.statue(gu, gv, { heightM: 2, pose: god === "Venus" ? "draped" : "athlete", body: p.marble, pedestalH: 0.8, pedestalStone: p.granite, yawDeg: side + v * 48 + 180 });
      s.label(god, gu, gv, 3.4);
      s.brazier(u * 14.4, v * 4.4, 1.6);
    }
  }
  // The round basin under the oculus of light, with its jet, and lamps and side tables of wine round it.
  const [x, z] = s.at(0, 0);
  s.disc(0, 0, 4.4, 0.12, p.marble, 30);
  curvedWall(s, 0, 0, 4, 0, 360, 20, 0.5, 0.6, p.marble);
  s.disc(0, 0, 3.8, 0.42, p.water, 24);
  s.box(0, 0, 0.1, 0.7, 0.7, 1.1, p.porphyry);
  s.disc(0, 0, 0.9, 1.22, p.water, 14);
  s.m.box(x, s.y(1.22), z, 0.05, 0.42, 0.05, p.water);
  for (const deg of [72, 108, 252, 288]) { const [bu, bv] = polar(9.6, deg); s.brazier(bu, bv, 1.8); }
  for (const deg of [18, 162, 198, 342]) {
    const [tu, tv] = polar(10.4, deg);
    s.box(tu, tv, 0.72, 0.7, 1.6, 0.08, p.marble, rad(deg)); s.box(tu, tv, 0.06, 0.24, 1.1, 0.66, p.bronze, rad(deg));
    s.box(tu, tv - 0.4, 0.8, 0.22, 0.22, 0.34, p.gilt); s.box(tu, tv + 0.4, 0.8, 0.3, 0.3, 0.12, p.gilt);
  }
  // The porch: doorway columns, bronze door leaves folded back, benches for the attendants.
  s.slab(-3.6, 3.6, 13.2, 16.4, 0.03, p.giallo, 0.05);
  for (const u of [-1, 1] as const) {
    s.column(u * 2.4, 13.2, 0.05, 0.3, 4.2, "corinthian", p.porphyry, p.marble);
    s.box(u * 2.1, 15.6, 0.05, 0.12, 1.5, 3.8, p.bronze);
    s.bench(u * 3.3, 14.8, 2, 0.45, 0.46, Math.PI / 2);
  }
  s.label("Round basin under the ribbed dome", 0, 0, 2.6);
  s.label("Dining exedra with curved couch", 18.4, 0, 1.8);
  s.label("South-east porch", 0, 15, 2.8);
  return s.faces();
}

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Macellum Liviae: seventeen shops a side by trade, their counters, the porticoes, the fountain house and basins. */
export function macellumLiviaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV, bay = (2 * hu) / 17, front = hv - 4.8;
  s.slab(-hu + 0.5, hu - 0.5, -hv + 0.5, hv - 0.5, 0, p.trav, 0.04);
  s.slab(-hu + 4, hu - 4, -front + 2.8, front - 2.8, 0.04, p.floor, 0.03);
  for (const side of [-1, 1] as const) {
    for (let i = 0; i <= 17; i++) s.wall(-hu + 0.3 + (i * (2 * hu - 0.6)) / 17, side * front, -hu + 0.3 + (i * (2 * hu - 0.6)) / 17, side * (hv - 0.5), 0.4, 3, p.tufa);
    ROW(17, -hu + bay / 2, hu - bay / 2).forEach((u, i) => {
      const trade = (i + (side > 0 ? 2 : 0)) % 5, v = side * (front + 0.7), back = side * (hv - 1.1);
      s.counter(u - 0.5, v, 2.6);
      if (trade === 0) { s.rack(u, back, 3.4); for (const d of [-1, 0, 1]) s.box(u + d, side * (front + 2.4), 0, 0.7, 0.7, 0.75, p.wood); } // Butcher: meat racks and chopping blocks.
      if (trade === 1) { s.pool(u - 1.6, u + 1.6, Math.min(back, back - side * 1.6), Math.max(back, back - side * 1.6), p.marble, p.water, 0.6); s.box(u, v, 1.03, 1.4, 0.5, 0.08, p.granite); } // Fishmonger: live tank and slab.
      if (trade === 2) for (const d of [-1.4, -0.7, 0, 0.7, 1.4]) s.jar(u + d, back, 0.3, 1.1); // Oil and wine.
      if (trade === 3) { for (const d of [-1.2, 0, 1.2]) s.box(u + d, side * (front + 2.7), 0, 0.9, 0.9, 0.6, d ? p.straw : p.terra); s.stack(u, back, 2.6, 0.7, 1.5, p.straw, 4); } // Greengrocer and grain sacks.
      if (trade === 4) { s.stack(u - 0.8, back, 1.4, 0.9, 1.4, p.wood, 3); s.bench(u + 1, side * (front + 2.6), 1.4, 0.4, 0.45, Math.PI / 2); } // Baskets, crates and a stool.
    });
    for (const u of ROW(20, -hu + 4, hu - 4)) s.stub(u, side * (front - 2.7), 0.04, 0.27, 3, p.trav);
    for (const u of [-28, -10, 10, 28]) s.brazier(u, side * (front - 1.6), 1.3);
  }
  // The round fountain house with Livia's Concord, two basins, and the weights and measures table.
  curvedWall(s, 0, 0, 3.2, 0, 360, 16, 0.4, 0.7, p.trav);
  s.disc(0, 0, 3.1, 0.52, p.water, 18);
  for (let i = 0; i < 8; i++) { const [u, v] = polar(2.7, 45 * i); s.stub(u, v, 0.4, 0.2, 2.4, p.marble); }
  s.statue(0, 0, { heightM: 2, pose: "draped", attribute: "cornucopia-rudder", headgear: "diadem", body: p.marble, accent: p.gilt, pedestalH: 1, pedestalStone: p.trav, baseM: 0.3 });
  for (const u of [-20, 20]) s.pool(u - 6.4, u + 6.4, -1.3, 1.3, p.trav, p.water, 0.5);
  for (const [u, god] of [[-32, "Mercury"], [32, "Hercules"]] as const) {
    s.statue(u, 0, { heightM: 1.9, pose: "athlete", body: p.bronze, accent: p.gilt, pedestalH: 1.1, pedestalStone: p.marble, yawDeg: u < 0 ? 0 : 180 });
    s.altar(u + (u < 0 ? 2.4 : -2.4), 0, 0.9, 0.7, 0.95);
    s.label(god, u, 0, 3.4);
  }
  s.box(9.5, 0, 0.62, 2.6, 0.9, 0.12, p.marble); s.box(8.5, 0, 0, 0.25, 0.8, 0.62, p.trav); s.box(10.5, 0, 0, 0.25, 0.8, 0.62, p.trav);
  s.label("Fountain house in the middle of the court", 0, 0, 3.6);
  s.label("Table of the public measures", 9.5, 0, 1.6);
  s.label("Shops: butchers, fishmongers, oil and wine, greengrocers", -hu + bay * 4, front, 1.8);
  return s.faces();
}

/** Nymphaeum of Alexander: the inlet channel of the Aqua Iulia, settling tanks, five conduits and the front basin. */
export function nymphaeumAlexandriFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s;
  s.slab(-9, 9, -11.4, 2, 0, p.coccio, 0.05);
  s.slab(-14, 14, 2.4, 11, 0, p.marble, 0.05);
  s.wall(-9, -11.5, 9, -11.5, 0.8, 3.6, p.brick); s.wall(-9, -11.5, -12.4, 2, 0.9, 3.6, p.brick); s.wall(9, -11.5, 12.4, 2, 0.9, 3.6, p.brick);
  s.wall(-12.4, 2.3, 12.4, 2.3, 1, 3.8, p.marble);
  // The channel runs in at the back, splits round a cutwater and feeds the settling tanks one after the other.
  s.pool(-1.6, 1.6, -11, -7.4, p.trav, p.water, 1.5);
  for (const e of [-1, 1] as const) {
    s.pool(e * 1.9, e * 7.6, -7, -3.2, p.coccio, p.water, 1.2);
    s.wall(e * 1.7, -7.2, e * 1.7, 1.6, 0.6, 2.8, p.brick);
    s.wall(e * 6.4, -2.8, e * 6.4, 1.6, 0.6, 2.8, p.brick);
    s.pool(e * 2.2, e * 6, -2.6, 1.4, p.coccio, p.water, 0.9);
    s.pool(e * 6.9, e * 10.8, -2.6, 1.4, p.coccio, p.water, 0.9);
    s.box(e * 8.2, -9.2, 0, 1.6, 0.7, 0.8, p.wood); s.rack(e * 5.2, -10.7, 3.2); s.brazier(e * 3.4, -9, 1.4);
    s.bench(e * 5.8, -8.6, 2, 0.45);
  }
  s.pool(-1.3, 1.3, -6.8, -1.8, p.coccio, p.water, 0.9); // The floor before it is the keeper's place at the taps.
  // The lead conduits with their bronze taps go through the front wall to the five spouts.
  for (const u of [-9.6, -4.8, 0, 4.8, 9.6]) {
    s.box(u, 2.3, 1.1, 0.34, 2.6, 0.34, p.iron); s.box(u, 1.2, 1.4, 0.16, 0.16, 0.6, p.bronze); s.box(u, 1.2, 1.95, 0.7, 0.1, 0.1, p.bronze);
    s.box(u, 3.3, 0.8, 0.9, 0.08, 1.2, p.water); s.box(u, 2.86, 1.6, 2.2, 0.1, 2, u % 9.6 ? p.porphyry : p.giallo);
  }
  s.pool(-12, 12, 3, 5, p.trav, p.water, 0.7);
  const rim = Array.from({ length: 13 }, (_, i): [number, number] => [14 * Math.cos((i * Math.PI) / 12), 5.6 + 5.4 * Math.sin((i * Math.PI) / 12)]);
  for (let i = 0; i < 12; i++) s.wall(rim[i]![0], rim[i]![1], rim[i + 1]![0], rim[i + 1]![1], 0.5, 0.9, p.marble);
  for (let k = 0; k < 6; k++) { const v = 5.5 + k * 0.9, w = 13.6 * Math.sqrt(Math.max(0, 1 - ((v + 0.45 - 5.6) / 5.4) ** 2)); s.slab(-w, w, v, v + 0.9, 0.35, p.water, 0.1); }
  for (const [u, god] of [[-7.2, "Oceanus"], [7.2, "Tellus"]] as const) {
    s.statue(u, 4, { heightM: 2.1, pose: god === "Tellus" ? "draped" : "standing", attribute: god === "Tellus" ? "cornucopia-rudder" : "trident", body: p.marble, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.trav, baseM: 0.5, yawDeg: 90 });
    s.label(god, u, 4, 3.8);
  }
  for (const [u, v] of [[-13.2, 4.4], [13.2, 4.4], [-7.9, 11.3], [7.9, 11.3], [0, 12]] as const) s.brazier(u, v, 1.8);
  s.label("Inlet of the Aqua Iulia", 0, -9.2, 2.6);
  s.label("Settling tanks and bronze taps", 4.2, -0.6, 2.4);
  s.label("Front basin, open to the street", 0, 8, 1.6);
  return s.faces();
}

/** Hall of Maecenas: seven curved marble steps in the apse with water over them, garden pictures in the niches, couches. */
export function auditoriumMaecenatisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV, apse = hv - 0.35, u0 = -hu + apse, end = hu - 3.4, green = "#5d7f4d", sky = "#7fa3ad";
  s.slab(u0, end - 0.4, -hv + 0.5, hv - 0.5, 0, p.marble, 0.05);
  s.slab(u0 + 1.4, end - 1.6, -hv + 1.4, hv - 1.4, 0.05, p.floor, 0.03);
  s.disc(u0, 0, apse - 0.5, 0.02, p.marble, 24);
  // Seven concentric steps rise round the apse, each lined in cipollino, a runnel of water down the middle.
  for (let k = 0; k < 7; k++) curvedWall(s, u0, 0, 1.55 + k * 0.42, 96, 264, 12, 0.42, 0.24 * (k + 1), k % 2 ? p.granite : p.marble);
  for (let k = 0; k < 7; k++) s.box(u0 - 1.55 - k * 0.42, 0, 0.24 * (k + 1), 0.44, 0.7, 0.03, p.water);
  s.pool(u0 + 0.2, u0 + 2.2, -1.3, 1.3, p.marble, p.water, 0.3);
  curvedWall(s, u0, 0, apse - 0.35, 92, 268, 12, 0.3, 3.4, p.stucco);
  // Garden pictures on a red wall: painted hedges, a fountain and birds in each rectangular niche.
  const niche = (u: number, v: number, turn: number, i: number): void => {
    s.box(u, v, 0.9, 1.5, 0.12, 2, p.gilt, turn); s.box(u, v, 1, 1.3, 0.2, 1.8, sky, turn); s.box(u, v, 1, 1.3, 0.26, 0.7, green, turn);
    s.box(u, v, 1.6, 0.12, 0.28, 0.5, i % 2 ? p.marble : p.wood, turn); s.box(u, v, 2, 0.6, 0.28, 0.4, green, turn);
  };
  for (const side of [-1, 1] as const) {
    s.wall(u0, side * (hv - 0.65), end - 0.3, side * (hv - 0.65), 0.3, 3.4, p.porphyry);
    ROW(6, u0 + 1.6, end - 1.8).forEach((u, i) => niche(u, side * (hv - 0.82), 0, i));
    for (const u of [u0 + 4.6, u0 + 8.8]) { s.box(u, side * 2.7, 0.06, 2.2, 1.1, 0.46, p.wood); s.box(u, side * 2.7, 0.52, 2.1, 1, 0.14, p.cloth); s.box(u - 0.85, side * 2.7, 0.66, 0.3, 0.9, 0.2, p.gilt); }
    s.brazier(end - 1.4, side * 3.6, 1.3); s.brazier(u0 + 1, side * 4, 1.3);
  }
  for (const deg of [115, 147, 180, 213, 245]) { const [u, v] = polar(apse - 0.52, deg, u0, 0); niche(u, v, rad(deg + 90), deg); }
  // The reciter's table and lyre, a shelf of scrolls, the Muse and Bacchus beside the door.
  s.box(u0 + 6.7, 0, 0.62, 1.2, 1.2, 0.08, p.giallo); s.box(u0 + 6.7, 0, 0.06, 0.3, 0.3, 0.56, p.bronze); s.box(u0 + 6.7, 0.2, 0.7, 0.3, 0.1, 0.5, p.gilt);
  s.rack(end - 1, 0, 2.4, Math.PI / 2);
  for (const [v, god, pose, attribute] of [[-2.3, "Muse", "draped", "lyre"], [2.3, "Bacchus", "standing", "patera"]] as const) {
    s.statue(end - 2.4, v, { heightM: 1.8, pose, attribute, body: p.marble, accent: p.gilt, pedestalH: 0.7, pedestalStone: p.trav, yawDeg: 180 });
    s.label(god, end - 2.4, v, 3);
  }
  s.slab(end, hu - 0.4, -2.8, 2.8, 0, p.trav, 0.04);
  s.label("Seven marble steps with running water", u0 - 2.6, 0, 2.6);
  s.label("Garden pictures in the wall niches", u0 + 7, -hv + 1, 3);
  return s.faces();
}
