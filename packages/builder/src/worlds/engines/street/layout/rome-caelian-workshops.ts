// Cutaway interiors of the AD 320 Caelian working buildings (pure CitySolids): the Castra Peregrina barracks with
// armoury, forge and the shrine of Jupiter Redux, the vigiles station with its pumps, the Caput Africae stores, the
// Lateran building yard's workshops (stonecutters, carpenters, lime kiln, smithy), the Case Romane bakery and shops,
// the Thermae Severianae bath suite, and the pulled-down Castra Nova ground. Zero pews, desks or monitors.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));
const anvil = (s: Scene, u: number, v: number): void => { s.box(u, v, 0, 0.5, 0.5, 0.5, s.p.wood); s.box(u, v, 0.5, 0.9, 0.3, 0.2, s.p.iron); };
const forge = (s: Scene, u: number, v: number): void => { s.box(u, v, 0, 1.6, 1.2, 0.9, s.p.brick); s.box(u, v, 0.9, 1.0, 0.8, 0.12, s.p.flame); anvil(s, u + 2.0, v); };

/** Castra Peregrina: contubernia of eight bunks with a store and a hearth, the armoury, the forge and the shrine of Jupiter Redux. */
export function castraPeregrinaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV, wV = hv * 0.26, wU = hu * 0.2;
  s.slab(-hu * 0.98, hu * 0.98, -hv * 0.98, hv * 0.98, 0, p.coccio, 0.04);
  for (const side of [-1, 1]) {
    for (const u of ROW(Math.max(4, Math.floor(hu / 4.2)), -hu + wU + 1.5, hu - wU - 1.5)) {
      for (const [dv, turn] of [[0.0, 0], [1.1, 0], [2.2, 0], [3.3, 0]] as const) s.bunk(u, side * (hv - wV + 1.4 + dv * 1.0), turn);
      s.box(u + 1.9, side * (hv - 1.1), 0, 0.9, 0.9, 0.9, p.wood);
    }
  }
  for (const v of ROW(5, -hv * 0.4, hv * 0.4)) { s.bunk(-hu + 2.4, v, Math.PI / 2); s.bunk(hu - 2.4, v, Math.PI / 2); }
  for (const u of ROW(3, hu * 0.25, hu * 0.7)) { s.rack(u, -hv * 0.6, 3.0, 0); s.box(u, -hv * 0.6 + 1.2, 0, 1.2, 0.5, 0.5, p.wood); }
  forge(s, -hu * 0.7, hv * 0.3);
  s.label("Forge and armoury: helmets, shields and spears on racks", -hu * 0.7, hv * 0.3, 1.8);
  // Shrine of Jupiter Redux on the yard axis (Domitian's soldiers' vow), the standards and the altar.
  s.box(0, -hv * 0.28, 0, 8.4, 5.4, 0.5, p.marble);
  s.statue(0, -hv * 0.28 - 1.4, { heightM: 2.7, pose: "armed", attribute: "spear", headgear: "none", body: p.bronze, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, baseM: 0.5, yawDeg: 90 });
  s.altar(0, -hv * 0.28 + 1.9, 1.3, 1.0, 1.1, 0.5); s.brazier(-2.6, -hv * 0.28 + 1.9, 1.3, 0.5); s.brazier(2.6, -hv * 0.28 + 1.9, 1.3, 0.5);
  for (const v of [-3.4, 3.4]) s.statue(v, -hv * 0.28 + 0.8, { heightM: 1.9, pose: "standing", attribute: "shield", body: p.gilt, accent: p.gilt, pedestalH: 0.7, pedestalStone: p.trav, baseM: 0.5 });
  s.label("Shrine of Jupiter Redux with the unit standards (reconstructed)", 0, -hv * 0.28 - 1.4, 3.8);
  s.label("Contubernia: eight bunks, a table and a hearth each (typological)", 0, hv - wV + 2, 2.2);
  s.pool(-3, 3, -2, 2, p.marble, p.water, 0.5);
  s.label("Drill yard cistern", 0, 0, 1.2);
  s.statue(hu * 0.45, 0, { heightM: 2.4, pose: "armed", attribute: "spear-shield", headgear: "helmet", body: p.bronze, accent: p.gilt, pedestalH: 1.2, pedestalStone: p.marble, yawDeg: 180 });
  s.label("Mars Gradivus (a typological guess in its place)", hu * 0.45, 0, 4.0);
  return s.faces();
}

/** Statio Cohortis V Vigilum: pump, hand siphons, buckets and hooks, the watch's bunks, the lararium of the Genius. */
export function vigilesFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.coccio, 0.04);
  s.pool(-hu * 0.2, hu * 0.2, -hv * 0.2, hv * 0.2, p.marble, p.water, 0.5);
  for (const u of ROW(5, -hu * 0.8, hu * 0.8)) { s.rack(u, -hv + 1.4, 1.8, 0); s.jar(u, hv - 1.4, 0.4, 0.7); s.box(u + 0.5, hv - 1.4, 0, 0.4, 0.4, 0.3, p.wood); }
  for (const v of ROW(3, -hv * 0.5, hv * 0.5)) s.bunk(-hu + 2.4, v, Math.PI / 2);
  for (const u of [-1, 1]) { s.box(u * hu * 0.35, 0, 0, 1.4, 0.7, 1.0, p.wood); s.box(u * hu * 0.35, 0, 1.0, 0.2, 0.2, 1.6, p.bronze); }
  s.altar(hu * 0.6, 0, 1.1, 0.8, 1.1); s.statue(hu * 0.6, 0, { heightM: 1.1, pose: "standing", body: p.bronze, accent: p.gilt, baseM: 1.1 });
  s.label("Lararium of the Genius of the cohort (typological)", hu * 0.6, 0, 2.6);
  s.label("Pump, siphons, hooks and fire buckets (the Digest on the vigiles, attested)", -hu * 0.3, -hv + 1.4, 2.4);
  return s.faces();
}

/** Caput Africae: the stores and workshops of an imperial household depot, in the form of a courtyard of rooms (a guess). */
export function caputAfricaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.coccio, 0.04);
  for (const side of [-1, 1]) {
    for (const u of ROW(5, -hu * 0.8, hu * 0.8)) { s.jar(u, side * (hv - 3.2), 0.38, 1.2); s.stack(u + 1.0, side * (hv - 2.0), 1.3, 0.9, 1.0, p.wood, 4); }
  }
  for (const u of ROW(3, -hu * 0.5, hu * 0.5)) s.bench(u, 0, 2.6, 0.9, 0.9);
  s.pool(-3, 3, -2, 2, p.marble, p.water, 0.4);
  s.label("Stores of the imperial household: oil, wine and cloth (guessed, name only attested)", 0, hv - 3.2, 2.0);
  return s.faces();
}

/** The Lateran building yard's workshops: stonecutters' benches, carpenters' trestles, lime kilns and a smithy. */
export function lateranWorksFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.98, hu * 0.98, -hv * 0.98, hv * 0.98, 0, p.coccio, 0.04);
  for (const v of ROW(3, -hv * 0.2, hv * 0.4)) { s.box(-hu * 0.7, v, 0, 3.2, 1.2, 0.8, p.wood); s.box(-hu * 0.7, v, 0.8, 1.8, 0.8, 0.5, p.marble); s.box(-hu * 0.7 + 1.2, v + 0.5, 0.8, 0.5, 0.06, 0.06, p.iron); }
  s.label("Stonecutters: chisels, mallets and half-dressed capitals", -hu * 0.7, 0, 1.8);
  for (const u of ROW(3, -hu * 0.1, hu * 0.25)) { s.bench(u, 0.3, 3.8, 0.6, 0.8); for (let c = 0; c < 4; c++) s.box(u + c * 0.3 - 0.5, -1.8, 0, 0.2, 3.4, 0.3 + c * 0.05, p.wood); }
  s.label("Carpenters: trestles, tie beams and rafters for the east roof", hu * 0.05, 0, 1.6);
  for (const [ku, kv] of [[-hu * 0.55, -hv * 0.55], [-hu * 0.3, -hv * 0.6]] as const) { s.disc(ku, kv, 3.0, 0, p.brick, 14); s.box(ku, kv + 2.7, 0, 1.0, 0.5, 1.4, p.iron); }
  s.label("Lime kilns: limestone burned for the basilica mortar", -hu * 0.42, -hv * 0.57, 2.0);
  s.box(-hu * 0.05, -hv * 0.55, 0, 4.2, 3.0, 0.5, p.lime);
  forge(s, hu * 0.55, hv * 0.55);
  s.label("Smithy: clamps, nails and the crane's iron fittings", hu * 0.55, hv * 0.55, 1.8);
  for (let c = 0; c < 6; c++) s.box(hu * 0.6, -hv * 0.5, c * 0.42, 3.0, 1.2, 0.4, p.brick);
  s.statue(hu * 0.1, hv * 0.7, { heightM: 1.8, pose: "standing", attribute: "none", body: p.marble, accent: p.gilt, pedestalH: 0.5, pedestalStone: p.trav, yawDeg: 90 });
  s.label("A pagan statue from the Castra Nova awaiting the lime kiln (typological)", hu * 0.1, hv * 0.7, 2.8);
  return s.faces();
}

/** Case Romane del Celio: a baker's shop with a mill, oven and counter, the stair, the tavern counter, the domus rooms. */
export function caseRomaneFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.coccio, 0.04);
  // Bakery: two lava-stone mills, a kneading trough, a domed oven and loaf counter.
  for (const u of [-hu * 0.6, -hu * 0.35]) { s.box(u, -hv * 0.5, 0, 1.3, 1.3, 0.6, p.tufa); s.box(u, -hv * 0.5, 0.6, 0.9, 0.9, 0.9, p.granite); }
  s.box(-hu * 0.5, -hv * 0.1, 0, 2.2, 0.9, 0.8, p.wood);
  s.box(hu * 0.1, -hv * 0.5, 0, 2.4, 2.0, 1.1, p.brick); s.box(hu * 0.1, -hv * 0.5, 1.1, 1.8, 1.4, 0.7, p.brick); s.box(hu * 0.1, -hv * 0.5 + 1.0, 0.2, 0.9, 0.2, 0.5, s.p.flame);
  s.counter(hu * 0.45, -hv * 0.1, 3.2, 0);
  s.label("Pistrinum: mills, trough and oven (the insula's bakery, typological)", -hu * 0.45, -hv * 0.5, 2.0);
  // Taberna with a wine counter and sunk dolia, a lararium, the stair to the cenacula.
  s.counter(hu * 0.5, hv * 0.5, 4.2, 0); s.jar(hu * 0.2, hv * 0.55, 0.45, 1.1); s.jar(hu * 0.3, hv * 0.55, 0.45, 1.1);
  s.altar(-hu * 0.7, hv * 0.55, 0.9, 0.7, 1.0);
  s.statue(-hu * 0.7, hv * 0.55, { heightM: 0.55, pose: "standing", body: p.bronze, accent: p.gilt, baseM: 1.0 });
  s.label("Lararium of the household gods", -hu * 0.7, hv * 0.55, 2.0);
  for (let i = 0; i < 8; i++) s.box(-hu * 0.1 + i * 0.35, hv * 0.8, i * 0.3, 0.36, 1.0, 0.3, p.wood);
  s.label("Wooden stair to the upper flats", -hu * 0.1 + 1.4, hv * 0.8, 3.0);
  s.bench(hu * 0.7, hv * 0.1, 2.0, 0.6, 0.45);
  return s.faces();
}

/** Thermae Severianae (guessed): apodyterium, frigidarium pool, tepidarium, domed caldarium with tubs, praefurnium, palaestra. */
export function bathSuiteFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, true), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.96, hu * 0.96, -hv * 0.96, hv * 0.96, 0, p.floor, 0.04);
  s.pool(-hu * 0.55, -hu * 0.1, -hv * 0.25, hv * 0.25, p.marble, p.water, 0.7);
  s.label("Frigidarium pool", -hu * 0.32, 0, 1.4);
  s.pool(hu * 0.1, hu * 0.4, -hv * 0.2, hv * 0.2, p.marble, p.water, 0.5);
  s.label("Tepidarium", hu * 0.25, 0, 1.4);
  for (const dv of [-1, 1]) s.pool(hu * 0.55, hu * 0.8, dv * hv * 0.45 - 2, dv * hv * 0.45 + 2, p.marble, p.water, 0.55);
  s.disc(hu * 0.68, 0, 4.5, 0.02, p.porphyry, 20);
  s.label("Domed caldarium: hot tubs and the labrum", hu * 0.68, 0, 2.4);
  s.box(hu * 0.68, 0, 0, 1.2, 1.2, 1.0, p.marble);
  for (const v of ROW(6, -hv * 0.7, hv * 0.7)) s.bench(-hu * 0.8, v, 2.2, 0.6, 0.45);
  s.label("Apodyterium: benches and clothes niches", -hu * 0.8, 0, 1.4);
  s.box(hu * 0.92, 0, 0, 1.8, 3.0, 1.1, p.brick); s.box(hu * 0.92, 0, 1.1, 1.0, 1.0, 0.1, s.p.flame);
  s.label("Praefurnium: the stoking mouth heating the hypocaust", hu * 0.92, 0, 1.8);
  s.statue(-hu * 0.3, hv * 0.72, { heightM: 2.2, pose: "athlete", body: p.marble, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.trav });
  s.label("Palaestra statue of an athlete (typological; the baths themselves are a guess)", -hu * 0.3, hv * 0.72, 3.4);
  return s.faces();
}

/** Castra Nova ground AD 320: cut-down courses of brick walls, robbed cells, spoil, the one standing gate pier. */
export function castraNovaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.96, hu * 0.96, -hv * 0.94, hv * 0.94, 0, p.coccio, 0.04);
  for (const side of [-1, 1]) for (const u of ROW(12, -hu * 0.9, hu * 0.9)) s.box(u, side * hv * 0.5, 0.04, 0.6, hv * 0.5, 0.5, p.brick);
  s.box(0, 0, 0.04, hu * 0.5, hv * 0.34, 0.9, p.tufa);
  s.label("Foundations robbed to the first courses for the Lateran basilica (excavated 1934 under it, AD 320 state a reconstruction)", 0, 0, 1.8);
  return s.faces();
}
