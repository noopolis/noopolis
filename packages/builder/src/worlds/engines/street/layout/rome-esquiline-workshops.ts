// Cutaway interiors of the AD 320 Esquiline Part A training schools, hydraulic works, mint, warehouses and Subura
// tenements/workshops (pure CitySolids): Ludus Magnus, Ludus Matutinus & Dacicus, Thermae Titi, Sette Sale,
// Moneta Caesaris (+ San Clemente Mithraeum), Horrea Piperataria, 2-floor Insula Suburana (+ shop), Fullonica, Pistrinum.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene } from "./rome-caelian-plan-scene.ts";

const ROW = (n: number, a: number, b: number): number[] =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Ludus Magnus: continuous stepped oval practice arena with cavea tiers, pali training posts, Tuscan portico, 18 walled gladiator cells & armoury tunnel. */
export function ludusMagnusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.trav, 0.05);
  // Continuous stepped elliptical practice arena (sand floor + 2 stepped marble cavea seating tiers + imperial box).
  const arx = Math.min(24, hu * 0.50), arz = Math.min(16, hv * 0.44);
  s.disc(0, 0, Math.min(arx, arz), 0.06, p.floor, 32);
  for (const [mult, thick, h, mat] of [[1.04, 1.8, 1.3, p.marble], [1.14, 2.2, 2.2, p.trav]] as const) {
    for (let i = 0; i < 32; i++) {
      const a0 = (i * Math.PI * 2) / 32, a1 = ((i + 1) * Math.PI * 2) / 32;
      s.wall(Math.cos(a0) * arx * mult, Math.sin(a0) * arz * mult, Math.cos(a1) * arx * mult, Math.sin(a1) * arz * mult, thick, h, mat, 0.06);
    }
  }
  s.box(0, -arz * 1.18, 0.06, 8.0, 3.6, 2.8, p.porphyry); // Imperial / lanista viewing box.
  // Wooden practice posts (pali), weapon racks and practice shields inside the arena sand.
  for (const [u, v] of [[-11, -4], [-11, 4], [0, -6], [0, 6], [11, -4], [11, 4]] as const) {
    s.box(u, v, 0.08, 0.45, 0.45, 2.2, p.wood);
  }
  s.rack(-6, 0, 4.2, Math.PI / 2); s.rack(6, 0, 4.2, Math.PI / 2);
  // Four-sided Tuscan travertine portico + 18 individual walled gladiator contubernia (cells) with bunks & chests.
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.92, side * hv * 0.92, hu * 0.92, side * hv * 0.92, 0.85, 3.8, p.brick, 0.05);
    s.wall(-hu * 0.92, side * hv * 0.72, hu * 0.92, side * hv * 0.72, 0.65, 3.4, p.brick, 0.05);
    for (const u of ROW(12, -hu * 0.82, hu * 0.82)) s.column(u, side * hv * 0.64, 0.05, 0.34, 3.6, "doric", p.trav, p.trav);
    const cells = ROW(9, -hu * 0.80, hu * 0.80);
    for (let i = 0; i < cells.length; i++) {
      const u = cells[i]!;
      s.bunk(u, side * hv * 0.82, 0);
      s.box(u + 1.5, side * hv * 0.82, 0.05, 1.0, 0.65, 0.55, p.wood); // Gear chest.
      if (i < cells.length - 1) {
        const mid = (u + cells[i + 1]!) * 0.5;
        s.wall(mid, side * hv * 0.72, mid, side * hv * 0.92, 0.45, 3.4, p.brick, 0.05);
      }
    }
  }
  // West Armoury & subterranean gladiator tunnel mouth leading to the Colosseum hypogeum.
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.94, side * 3.2, -hu * 0.64, side * 3.2, 0.9, 3.6, p.brick, 0.05);
    s.brazier(-arx * 0.9, side * arz * 0.85, 1.15);
    s.brazier(arx * 0.9, side * arz * 0.85, 1.15);
  }
  s.rack(-hu * 0.78, -5.8, 6.2, 0); s.rack(-hu * 0.78, 5.8, 6.2, 0);
  s.label("Oval practice arena, stepped cavea and wooden training posts (pali)", 0, 0, 3.2);
  s.label("18 walled gladiator contubernia and Tuscan portico", 0, -hv * 0.80, 4.2);
  s.label("Armoury and subterranean tunnel to Colosseum", -hu * 0.78, 0, 4.0);
  return s.faces();
}

/** Ludus Matutinus / Ludus Dacicus: beast-fighter and Dacian gladiator courtyard barracks with arena, portico & cells. */
export function ludusMinorFixtures(kind: "matutinus" | "dacicus"): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
    s.slab(-hu * 0.92, hu * 0.92, -hv * 0.92, hv * 0.92, 0, p.trav, 0.05);
    s.slab(-hu * 0.50, hu * 0.50, -hv * 0.46, hv * 0.46, 0.05, p.floor, 0.05);
    for (const [u, v] of [[-hu * 0.25, 0], [0, -hv * 0.2], [0, hv * 0.2], [hu * 0.25, 0]] as const) {
      s.box(u, v, 0.1, 0.4, 0.4, 2.0, p.wood);
    }
    for (const side of [-1, 1] as const) {
      s.wall(-hu * 0.90, side * hv * 0.90, hu * 0.90, side * hv * 0.90, 0.75, 3.4, p.brick, 0.05);
      for (const u of ROW(6, -hu * 0.72, hu * 0.72)) {
        s.bunk(u, side * hv * 0.78, 0);
        s.column(u, side * hv * 0.56, 0.05, 0.3, 3.2, "doric", p.trav, p.trav);
      }
    }
    s.rack(-hu * 0.72, 0, hv * 0.8, Math.PI / 2);
    s.rack(hu * 0.72, 0, hv * 0.8, Math.PI / 2);
    s.label(kind === "matutinus" ? "Ludus Matutinus venatio training court and cells" : "Ludus Dacicus drill yard and barracks cells", 0, 0, 2.4);
    return s.faces();
  };
}

/** Baths of Titus (Thermae Titi): central frigidarium with plunge pools, twin caldaria, tepidarium and portico benches. */
export function thermaeTitiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.92, hu * 0.92, -hv * 0.92, hv * 0.92, 0, p.floor, 0.05);
  for (const side of [-1, 1] as const) s.wall(side * hu * 0.42, -hv * 0.85, side * hu * 0.42, hv * 0.85, 1.2, 4.0, p.brick, 0.05);
  s.slab(-hu * 0.40, hu * 0.40, -hv * 0.34, hv * 0.34, 0.05, p.giallo, 0.04);
  for (const side of [-1, 1] as const) {
    s.pool(side * hu * 0.65 - 7, side * hu * 0.65 + 7, -hv * 0.32, hv * 0.32, p.marble, p.water, 0.7);
    s.column(side * hu * 0.30, -hv * 0.25, 0.09, 0.55, 4.4, "corinthian", p.marble, p.marble);
    s.column(side * hu * 0.30, hv * 0.25, 0.09, 0.55, 4.4, "corinthian", p.marble, p.marble);
    s.bench(side * hu * 0.65, -hv * 0.62, 10, 0.75, 0.48);
    s.brazier(side * hu * 0.65, hv * 0.52, 1.3);
  }
  s.pool(-12, 12, hv * 0.48, hv * 0.82, p.marble, p.water, 0.7);
  s.label("Frigidarium and twin vaulted Caldaria (Thermae Titi)", 0, 0, 4.2);
  return s.faces();
}

/** Sette Sale: 9 parallel cocciopesto hydraulic chambers filled with water, staggered arched inter-chamber sluices & aqueduct intake manifold. */
export function setteSaleFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.08);
  // Perimeter containment walls + alternating apsed/rectangular buttress piers along the facade.
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.92, side * hv * 0.92, hu * 0.92, side * hv * 0.92, 1.1, 4.2, p.brick, 0.08);
    s.wall(side * hu * 0.92, -hv * 0.92, side * hu * 0.92, hv * 0.92, 1.1, 4.2, p.brick, 0.08);
  }
  // 8 parallel internal dividing walls (forming 9 vaulted chambers) with staggered arched passage gaps + standing water basins.
  const walls = ROW(8, -hu * 0.74, hu * 0.74);
  const edges = [-hu * 0.88, ...walls, hu * 0.88];
  for (let i = 0; i < edges.length - 1; i++) {
    const u0 = edges[i]! + 0.55, u1 = edges[i + 1]! - 0.55;
    if (u1 > u0 + 0.4) s.pool(u0, u1, -hv * 0.82, hv * 0.82, p.coccio, p.water, 1.1);
  }
  for (let i = 0; i < walls.length; i++) {
    const u = walls[i]!;
    const gapV = ((i % 3) - 1) * hv * 0.44;
    // Split each wall into 2 segments leaving a staggered diagonal sluice arch between chambers.
    if (gapV - 2.2 > -hv * 0.86) s.wall(u, -hv * 0.86, u, gapV - 2.2, 0.78, 3.9, p.coccio, 0.08);
    if (gapV + 2.2 < hv * 0.86) s.wall(u, gapV + 2.2, u, hv * 0.86, 0.78, 3.9, p.coccio, 0.08);
    s.box(u, gapV, 3.2, 0.82, 4.6, 0.75, p.brick); // Arched lintel over staggered sluice opening.
  }
  // North aqueduct intake manifold channel + bronze sluice valves feeding the Baths of Trajan.
  // It ends short of the west chambers, where the keeper of the cistern stands.
  s.box(hu * 0.11, -hv * 0.86, 0.08, hu * 1.18, 2.2, 1.8, p.trav);
  for (const u of ROW(5, -hu * 0.42, hu * 0.6)) s.box(u, -hv * 0.82, 1.88, 0.9, 0.9, 1.1, p.bronze);
  s.brazier(-hu * 0.8, -hv * 0.86, 1.15); s.brazier(hu * 0.8, -hv * 0.86, 1.15);
  s.label("9 parallel cocciopesto cistern chambers with staggered sluices (~8M litres)", 0, 0, 4.6);
  s.label("Aqueduct intake manifold and bronze sluice gates", 0, -hv * 0.84, 3.6);
  return s.faces();
}

/** Moneta Caesaris + San Clemente Mithraeum: walled peperino mint officinae, melting furnaces, coin-striking anvils, bullion strongroom & Mithraeum. */
export function monetaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.trav, 0.05);
  // Peperino tuff perimeter walls + colonnaded bullion courtyard + central guarded strongroom.
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.92, side * hv * 0.92, hu * 0.92, side * hv * 0.92, 1.0, 4.2, p.tufa, 0.05);
    s.wall(side * hu * 0.92, -hv * 0.92, side * hu * 0.92, hv * 0.92, 1.0, 4.2, p.tufa, 0.05);
    for (const u of ROW(6, -hu * 0.44, hu * 0.36)) s.column(u, side * hv * 0.42, 0.05, 0.34, 3.6, "doric", p.tufa, p.trav);
  }
  // Bullion strongroom in the center court with stacked gold/silver ingots and iron security grille.
  const strong = -hu * 0.04;
  for (const side of [-1, 1] as const) {
    s.wall(strong + side * 4.5, -3, strong + side * 4.5, 3, 0.5, 2.8, p.tufa, 0.05);
    s.wall(strong + side * 0.9, 3, strong + side * 4.75, 3, 0.5, 2.8, p.tufa, 0.05); // The guarded doorway stays open.
  }
  s.wall(strong - 4.75, -3, strong + 4.75, -3, 0.5, 2.8, p.tufa, 0.05);
  s.stack(strong - 2.6, 0, 2.4, 1.8, 1.3, p.gilt, 5);
  s.stack(strong + 2.6, 0, 2.4, 1.8, 1.3, p.marble, 5);
  // West & North Officinae (minting bays): brick melting furnaces with flames, coin-striking anvils, die-cutting benches & blank-flan chests.
  s.wall(-hu * 0.56, -hv * 0.88, -hu * 0.56, hv * 0.88, 0.75, 3.8, p.tufa, 0.05);
  for (const v of ROW(5, -hv * 0.68, hv * 0.68)) {
    s.box(-hu * 0.78, v, 0.05, 2.8, 2.4, 2.1, p.brick); // Melting furnace.
    s.brazier(-hu * 0.68, v, 1.1);
    s.box(-hu * 0.42, v, 0.05, 1.1, 1.1, 0.85, p.wood); // Anvil stump.
    s.box(-hu * 0.42, v, 0.90, 0.7, 0.55, 0.42, p.iron); // Coin-striking iron anvil.
  }
  for (const u of ROW(4, -hu * 0.36, hu * 0.44)) {
    s.counter(u, -hv * 0.72, 3.8, 0); // Die-cutting and weighing tables.
    s.box(u, -hv * 0.56, 0.05, 1.4, 0.9, 0.7, p.wood); // Blank-flan chest.
  }
  // South-east San Clemente Mithraeum: walled vaulted chamber with flanking reclining podia, mosaic aisle & Tauroctony altar.
  s.wall(hu * 0.24, hv * 0.18, hu * 0.88, hv * 0.18, 0.8, 3.8, p.brick, 0.05);
  s.wall(hu * 0.24, hv * 0.18, hu * 0.24, hv * 0.88, 0.8, 3.8, p.brick, 0.05);
  s.slab(hu * 0.28, hu * 0.84, hv * 0.24, hv * 0.84, 0.05, p.porphyry, 0.05);
  for (const side of [-1, 1] as const) {
    s.box(hu * 0.56 + side * 3.8, hv * 0.56, 0.10, 2.2, 9.5, 1.0, p.brick); // Reclining masonry triclinium podia.
  }
  s.altar(hu * 0.56, hv * 0.30, 2.0, 1.4, 1.35); // Tauroctony relief altar.
  s.brazier(hu * 0.56 - 2.0, hv * 0.34, 1.1); s.brazier(hu * 0.56 + 2.0, hv * 0.34, 1.1);
  s.label("Moneta Caesaris: furnaces, coin anvils and bullion strongroom", -hu * 0.34, -hv * 0.20, 4.0);
  s.label("San Clemente Mithraeum (podia and Tauroctony altar)", hu * 0.56, hv * 0.56, 3.6);
  return s.faces();
}

/** Horrea Piperataria (surviving AD 320 spice-trade wing): walled storage bays, stacked pepper sacks, amphorae & steelyard counters. */
export function horreaPiperatariaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.05);
  s.wall(-hu * 0.92, -hv * 0.90, hu * 0.92, -hv * 0.90, 0.75, 3.6, p.brick, 0.05);
  const cols = ROW(5, -hu * 0.72, hu * 0.72);
  for (let i = 0; i < cols.length; i++) {
    const u = cols[i]!;
    s.stack(u, -hv * 0.45, 2.4, 1.8, 1.5, p.plaster, 5); // Spice sacks (pepper, cinnamon, frankincense).
    s.jar(u - 0.9, hv * 0.12, 0.34, 1.1); s.jar(u + 0.9, hv * 0.12, 0.34, 1.1);
    s.counter(u, hv * 0.58, 3.2, 0);
    if (i < cols.length - 1) s.wall((u + cols[i + 1]!) * 0.5, -hv * 0.90, (u + cols[i + 1]!) * 0.5, -hv * 0.05, 0.45, 3.2, p.brick, 0.05);
  }
  s.label("Pepper and eastern spice sacks (Horrea Piperataria)", 0, -hv * 0.45, 2.6);
  s.label("Spice merchant counters and amphorae", 0, hv * 0.58, 2.2);
  return s.faces();
}

/** Subura Flagship Insula (2-floor cutaway): Floor 0 Thermopolium + Sandaliarius shoemaker shop; Floor 1 four-room Cenaculum flats. */
export function insulaSuburanaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s0 = openScene(frame, false), { p } = s0, hu = s0.halfU, hv = s0.halfV;
  s0.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.05);
  // Dividing party wall + back-storeroom partitions creating 4 ground-floor rooms (2 street tabernae + 2 back storerooms).
  s0.wall(0, -hv * 0.90, 0, hv * 0.90, 0.55, 3.6, p.brick, 0.05);
  s0.wall(-hu * 0.90, -hv * 0.28, -hu * 0.24, -hv * 0.28, 0.45, 3.4, p.brick, 0.05);
  s0.wall(hu * 0.24, -hv * 0.28, hu * 0.90, -hv * 0.28, 0.45, 3.4, p.brick, 0.05);
  // West taberna: Thermopolium (L-counter with set-in dolia, cooking hearth, dining benches, wine amphorae rack & back pantry).
  s0.counter(-hu * 0.48, hv * 0.48, 6.2, 0);
  s0.counter(-hu * 0.16, hv * 0.14, 4.2, Math.PI / 2);
  s0.brazier(-hu * 0.58, hv * 0.16, 1.15);
  s0.bench(-hu * 0.62, hv * 0.74, 4.4, 0.6, 0.45);
  s0.bench(-hu * 0.62, hv * 0.22, 3.2, 0.9, 0.78); // Patron dining table.
  for (const u of ROW(6, -hu * 0.80, -hu * 0.16)) s0.jar(u, -hv * 0.68, 0.32, 1.1);
  s0.rack(-hu * 0.50, -hv * 0.44, 6.4, 0); // Pantry amphorae shelves.
  // East taberna: Sandaliarius (shoemaker workshop: cobbler benches, leather hide stacks, shoe display racks & street counter).
  s0.counter(hu * 0.48, hv * 0.56, 6.0, 0); // Street shoe counter.
  s0.bench(hu * 0.48, hv * 0.16, 5.4, 1.05, 0.82); // Main cobbler workbench.
  s0.bench(hu * 0.48, hv * 0.34, 4.2, 0.5, 0.44); // Cobbler stools/bench.
  s0.rack(hu * 0.78, hv * 0.18, 5.0, Math.PI / 2); // Finished sandal racks.
  s0.stack(hu * 0.62, -hv * 0.62, 2.8, 1.8, 1.3, p.wood, 6); // Leather hides & wooden lasts.
  s0.stack(hu * 0.26, -hv * 0.62, 2.2, 1.6, 1.1, p.cloth, 5); // Dyed leather bundles.
  s0.label("Ground-floor Thermopolium: L-counter with dolia and wine pantry", -hu * 0.48, hv * 0.25, 2.2);
  s0.label("Sandaliarius shoemaker workshop and street counter", hu * 0.48, hv * 0.15, 2.2);

  // Floor 1: 4 partitioned Upper-floor Cenaculum apartment rooms (2 west, 2 east) with beds, tables, chests, shelves & braziers.
  const s1 = openScene(frame, false);
  s1.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.wood, 0.05);
  s1.wall(0, -hv * 0.90, 0, hv * 0.90, 0.42, 3.0, p.plaster, 0.05);
  s1.wall(-hu * 0.90, 0, -hu * 0.22, 0, 0.35, 2.9, p.plaster, 0.05);
  s1.wall(hu * 0.22, 0, hu * 0.90, 0, 0.35, 2.9, p.plaster, 0.05);
  for (const side of [-1, 1] as const) {
    // North bedrooms (two bunks + clothes chest + wall shelf).
    s1.bunk(side * hu * 0.62, -hv * 0.56, 0);
    s1.bunk(side * hu * 0.30, -hv * 0.56, 0);
    s1.box(side * hu * 0.72, -hv * 0.20, 0.05, 1.6, 0.75, 0.7, p.wood);
    s1.rack(side * hu * 0.50, -hv * 0.82, 5.4, 0);
    // South living/dining rooms (dining table, benches, brazier, water amphorae, household chest).
    s1.bench(side * hu * 0.48, hv * 0.42, 3.6, 1.1, 0.76);
    s1.bench(side * hu * 0.48, hv * 0.66, 3.6, 0.5, 0.45);
    s1.bench(side * hu * 0.48, hv * 0.18, 3.6, 0.5, 0.45);
    s1.brazier(side * hu * 0.20, hv * 0.42, 0.95);
    s1.jar(side * hu * 0.78, hv * 0.64, 0.3, 0.95); s1.jar(side * hu * 0.78, hv * 0.36, 0.3, 0.95);
    s1.box(side * hu * 0.76, hv * 0.14, 0.05, 1.4, 0.7, 0.65, p.wood);
  }
  s1.label("Upper cenaculum apartment (west 2-room flat)", -hu * 0.48, 0, 2.4);
  s1.label("Upper cenaculum apartment (east 2-room flat)", hu * 0.48, 0, 2.4);
  return [s0.faces()[0]!, s1.faces()[0]!];
}

/** Subura Fullonica (laundry): stepped rinsing vats, treading stalls, cloth press and drying rails. */
export function fullonicaSuburaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.92, hu * 0.92, -hv * 0.92, hv * 0.92, 0, p.coccio, 0.05);
  for (const u of ROW(3, -hu * 0.55, hu * 0.15)) s.pool(u - 1.6, u + 1.6, -hv * 0.5, hv * 0.2, p.brick, p.water, 0.75);
  for (const v of ROW(4, -hv * 0.55, hv * 0.55)) s.box(hu * 0.62, v, 0.05, 1.6, 1.4, 0.9, p.terra);
  s.rack(0, hv * 0.62, hu * 1.1, 0);
  s.label("Stepped fulling vats and treading stalls", 0, -hv * 0.15, 1.8);
  return s.faces();
}

/** Subura Pistrinum (bakery): basalt rotary grain mills, kneading tables, domed brick bread oven and counter. */
export function pistrinumArgiletiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.92, hu * 0.92, -hv * 0.92, hv * 0.92, 0, p.trav, 0.05);
  for (const u of [-hu * 0.55, -hu * 0.15]) {
    s.disc(u, -hv * 0.25, 1.4, 0.05, p.tufa, 12);
    s.box(u, -hv * 0.25, 0.4, 0.9, 0.9, 1.1, p.tufa);
  }
  s.box(hu * 0.55, -hv * 0.25, 0.05, 4.2, 4.2, 2.2, p.brick);
  s.brazier(hu * 0.32, -hv * 0.25, 1.2);
  s.bench(0, hv * 0.28, 5.4, 1.0, 0.85);
  s.counter(0, hv * 0.68, 6.2, 0);
  s.label("Rotary grain mills and domed bread oven", 0, -hv * 0.25, 2.4);
  return s.faces();
}
