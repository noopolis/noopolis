// Cutaway interiors of the AD 320 Esquiline Part A gladiatorial schools, Baths of Titus, Sette Sale cistern,
// Imperial Mint (Moneta + Mithraeum), Horrea Piperataria spice warehouse, Subura Insula with ground-floor
// Thermopolium and Sandaliarius shoemaker shop, and Subura Fullonica and Pistrinum workshops. Pure CitySolids.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene } from "./rome-caelian-plan-scene.ts";

const ROW = (n: number, a: number, b: number): number[] =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Ludus Magnus: oval practice arena with wooden training posts (pali), gladiator cells with bunks, weapons rack and Colosseum tunnel. */
export function ludusMagnusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.trav, 0.05);
  // Central oval practice arena with wooden training posts (pali) and stepped cavea.
  s.disc(0, 0, Math.min(24, hv * 0.52), 0.06, p.floor, 24);
  for (const [u, v] of [[-9, -4], [9, -4], [-9, 4], [9, 4], [0, 0]] as const) {
    s.box(u, v, 0.06, 0.35, 0.35, 1.9, p.wood); // Palus training posts.
  }
  // Gladiator contubernia (bunks and weapon racks) along north and south barrack ranges.
  for (const side of [-1, 1] as const) {
    for (const u of ROW(7, -hu * 0.72, hu * 0.72)) {
      s.bunk(u, side * (hv - 5.2), 0);
      s.stub(u, side * (hv - 10.5), 0.05, 0.36, 3.6, p.trav);
    }
  }
  s.rack(-hu + 5.5, 0, 12, Math.PI / 2);
  s.box(-hu + 2.5, -8, 0.05, 4.5, 3.2, 2.2, p.brick); // Tunnel west toward Colosseum.
  s.label("Oval practice arena with wooden training posts (pali)", 0, 0, 2.4);
  s.label("Gladiator contubernia and Tuscan portico", 0, -hv + 6, 2.6);
  s.label("Armoury and subterranean tunnel to Colosseum", -hu + 5.5, 0, 2.8);
  return s.faces();
}

/** Ludus Matutinus (beast-fighters) and Ludus Dacicus (gladiators): practice court, pens/weapons racks and cells. */
export function ludusMinorFixtures(kind: "matutinus" | "dacicus"): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame) => {
    const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
    s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.05);
    s.slab(-hu * 0.45, hu * 0.45, -hv * 0.42, hv * 0.42, 0.06, p.floor, 0.04);
    for (const side of [-1, 1] as const) {
      for (const u of ROW(5, -hu * 0.65, hu * 0.65)) s.bunk(u, side * (hv - 4.2), 0);
    }
    if (kind === "matutinus") {
      for (const v of [-5, 0, 5]) s.box(hu - 5, v, 0.06, 3.4, 3.2, 2.1, p.iron);
      s.label("Venatio practice ring and beast-fighter pens", 0, 0, 2.4);
    } else {
      s.rack(hu - 5, 0, 10, Math.PI / 2);
      s.label("Gladiatorial drill yard and weapons rack", 0, 0, 2.4);
    }
    return s.faces();
  };
}

/** Baths of Titus: symmetrical Flavian frigidarium pools, tepidarium, twin caldaria and apodyterium benches. */
export function thermaeTitiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.floor, 0.05);
  s.pool(-12, 12, -8, 4, p.marble, p.water, 0.65);
  for (const side of [-1, 1] as const) {
    s.disc(side * hu * 0.34, hv * 0.52, 8.5, 0.06, p.porphyry, 20);
    s.pool(side * hu * 0.34 - 4, side * hu * 0.34 + 4, hv * 0.46, hv * 0.62, p.marble, p.water, 0.6);
    s.bench(side * hu * 0.68, -hv * 0.35, 8, 0.65, 0.45);
  }
  s.label("Frigidarium plunge pool (Palladio plan)", 0, -2, 1.8);
  s.label("Twin domed caldaria overlooking Colosseum", hu * 0.34, hv * 0.52, 2.2);
  return s.faces();
}

/** Sette Sale cistern: 9 parallel barrel-vaulted hydraulic chambers lined in waterproof cocciopesto with staggered arches. */
export function setteSaleFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.coccio, 0.08);
  const wallsU = ROW(10, -hu * 0.88, hu * 0.88);
  for (let i = 0; i < wallsU.length; i++) {
    const u = wallsU[i]!;
    s.wall(u, -hv * 0.86, u, hv * 0.86, 0.75, 4.2, p.brick, 0.08);
    if (i + 1 < wallsU.length) {
      const mid = (u + wallsU[i + 1]!) / 2;
      s.pool(mid - 1.6, mid + 1.6, -hv * 0.78, hv * 0.78, p.coccio, p.water, 0.5);
    }
  }
  s.label("Nine cocciopesto hydraulic chambers (8M litres)", 0, 0, 4.5);
  return s.faces();
}

/** Moneta Caesaris (Imperial Mint under San Clemente): coin-striking officinae, melting furnaces, strongroom + Mithraeum. */
export function monetaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.trav, 0.05);
  // Coin-striking officinae (anvils, die-cutting benches, melting furnaces).
  for (const u of ROW(5, -hu * 0.65, hu * 0.25)) {
    s.box(u, -hv * 0.45, 0.05, 0.9, 0.9, 0.85, p.iron); // Coin-striking anvils.
    s.bench(u, -hv * 0.68, 2.6, 0.75, 0.82); // Die-cutting benches.
  }
  s.box(-hu * 0.55, hv * 0.45, 0.05, 3.2, 2.8, 1.8, p.brick);
  s.brazier(-hu * 0.55, hv * 0.45, 1.5); // Bullion melting furnace.
  s.stack(-hu * 0.15, hv * 0.45, 3.2, 1.6, 1.1, p.gilt, 4); // Struck bronze/gold bullion chests.
  // Adjacent vaulted San Clemente Mithraeum (reclining masonry benches + Tauroctony altar).
  s.slab(hu * 0.42, hu * 0.9, -hv * 0.55, hv * 0.55, 0.06, p.tufa, 0.05);
  for (const side of [-1, 1] as const) s.box(hu * 0.66, side * hv * 0.36, 0.11, hu * 0.42, 1.6, 0.75, p.plaster);
  s.altar(hu * 0.82, 0, 1.4, 1.1, 1.3);
  s.brazier(hu * 0.72, -1.2, 0.9); s.brazier(hu * 0.72, 1.2, 0.9);
  s.label("Imperial Mint officinae: coin anvils and melting furnace", -hu * 0.35, -hv * 0.45, 2.2);
  s.label("San Clemente Mithraeum and Tauroctony altar (excavated)", hu * 0.76, 0, 2.2);
  return s.faces();
}

/** Horrea Piperataria (surviving AD 320 spice-trade wing): stacked pepper sacks, amphorae, steelyard counters. */
export function horreaPiperatariaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.05);
  for (const u of ROW(5, -hu * 0.72, hu * 0.72)) {
    s.stack(u, -hv * 0.45, 2.2, 1.6, 1.3, p.plaster, 4); // Spice sacks (pepper, cinnamon, frankincense).
    s.jar(u - 0.8, hv * 0.15, 0.32, 1.0); s.jar(u + 0.8, hv * 0.15, 0.32, 1.0);
    s.counter(u, hv * 0.58, 3.0, 0);
  }
  s.label("Pepper and eastern spice sacks (Horrea Piperataria)", 0, -hv * 0.45, 2.2);
  s.label("Spice merchant counters and amphorae", 0, hv * 0.58, 1.8);
  return s.faces();
}

/** Subura Flagship Insula (2-floor cutaway): Floor 0 Thermopolium + Sandaliarius shoemaker shop; Floor 1 Cenaculum flats. */
export function insulaSuburanaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s0 = openScene(frame, false), { p } = s0, hu = s0.halfU, hv = s0.halfV;
  s0.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.05);
  // West taberna: Thermopolium (L-shaped marble-topped counter with set-in dolia jars, wine amphorae rack, brazier).
  s0.counter(-hu * 0.48, hv * 0.36, 5.2, 0);
  s0.counter(-hu * 0.18, hv * 0.08, 3.4, Math.PI / 2);
  for (const u of ROW(5, -hu * 0.78, -hu * 0.22)) s0.jar(u, -hv * 0.58, 0.3, 1.05);
  s0.brazier(-hu * 0.5, -hv * 0.15, 1.0);
  s0.bench(-hu * 0.55, hv * 0.68, 3.6, 0.55, 0.45);
  // Dividing party wall between the two ground-floor tabernae.
  s0.wall(0, -hv * 0.86, 0, hv * 0.86, 0.45, 3.4, p.brick, 0.05);
  // East taberna: Sandaliarius (shoemaker / cobbler workshop of the Subura).
  s0.bench(hu * 0.46, 0, 4.4, 0.95, 0.82); // Cobbler workbench.
  s0.stack(hu * 0.62, -hv * 0.55, 2.2, 1.4, 1.1, p.wood, 5); // Leather hides & sole stacks.
  s0.counter(hu * 0.46, hv * 0.52, 4.6, 0); // Street-front shoe display counter.
  s0.label("Ground-floor Thermopolium: L-counter with dolia and wine jars", -hu * 0.46, hv * 0.2, 2.0);
  s0.label("Sandaliarius shoemaker workshop and street counter", hu * 0.48, 0, 2.0);

  // Floor 1: Upper-floor Cenaculum apartments (beds, tables, chests, braziers).
  const s1 = openScene(frame, false);
  s1.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.wood, 0.05);
  s1.wall(0, -hv * 0.86, 0, hv * 0.86, 0.35, 2.8, p.plaster, 0.05);
  for (const side of [-1, 1] as const) {
    s1.bunk(side * hu * 0.55, -hv * 0.45, 0);
    s1.bench(side * hu * 0.42, hv * 0.22, 2.2, 0.85, 0.72);
    s1.box(side * hu * 0.68, hv * 0.48, 0.05, 1.4, 0.7, 0.65, p.wood); // Household chest.
    s1.brazier(side * hu * 0.25, 0, 0.85);
  }
  s1.label("Upper cenaculum apartment (west flat)", -hu * 0.48, 0, 2.0);
  s1.label("Upper cenaculum apartment (east flat)", hu * 0.48, 0, 2.0);
  return [s0.faces()[0]!, s1.faces()[0]!];
}

/** Subura Fullonica (laundry): stepped rinsing vats, treading stalls, cloth press and drying rails. */
export function fullonicaSuburaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.92, hu * 0.92, -hv * 0.92, hv * 0.92, 0, p.coccio, 0.05);
  for (const u of ROW(3, -hu * 0.55, hu * 0.15)) s.pool(u - 1.6, u + 1.6, -hv * 0.5, hv * 0.2, p.brick, p.water, 0.75);
  for (const v of ROW(4, -hv * 0.55, hv * 0.55)) s.box(hu * 0.62, v, 0.05, 1.6, 1.4, 0.9, p.terra); // Treading stalls.
  s.rack(0, hv * 0.62, hu * 1.1, 0); // Drying rails.
  s.label("Stepped fulling vats and treading stalls", 0, -hv * 0.15, 1.8);
  return s.faces();
}

/** Subura Pistrinum (bakery): basalt rotary grain mills, kneading tables, domed brick bread oven and counter. */
export function pistrinumArgiletiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.92, hu * 0.92, -hv * 0.92, hv * 0.92, 0, p.trav, 0.05);
  for (const u of [-hu * 0.55, -hu * 0.15]) {
    s.disc(u, -hv * 0.25, 1.4, 0.05, p.tufa, 12);
    s.box(u, -hv * 0.25, 0.4, 0.9, 0.9, 1.1, p.tufa); // Basalt hourglass rotary mills.
  }
  s.box(hu * 0.55, -hv * 0.25, 0.05, 4.2, 4.2, 2.2, p.brick);
  s.brazier(hu * 0.32, -hv * 0.25, 1.2); // Domed bread oven mouth.
  s.bench(0, hv * 0.28, 5.4, 1.0, 0.85); // Kneading table.
  s.counter(0, hv * 0.68, 6.2, 0); // Street bread counter.
  s.label("Rotary grain mills and domed bread oven", 0, -hv * 0.25, 2.4);
  return s.faces();
}
