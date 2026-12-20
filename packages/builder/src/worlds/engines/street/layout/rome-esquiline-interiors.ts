// Cutaway interiors of the AD 320 Esquiline Part A monumental civic, imperial and cult buildings (pure CitySolids):
// Colosseum (re-exported from rome-esquiline-colosseum.ts), Basilica Nova (12 m Colossal Constantine in west apse,
// north tribunal apse), Temple of Venus and Roma (back-to-back Roma Aeterna and Venus Felix), Baths of Trajan,
// Templum Pacis (Pax, Severan Marble Plan wall, Basanite Nile), Rotunda of Divus Romulus, Temple of Tellus, Porticus Liviae.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene } from "./rome-caelian-plan-scene.ts";
export { COLOSSEUM_LIFT_COUNT, colosseumEsquilineFixtures } from "./rome-esquiline-colosseum.ts";

const ROW = (n: number, a: number, b: number): number[] =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Basilica of Maxentius and Constantine (Basilica Nova, AD 320): 12 m Colossal Constantine in west apse, 8 Proconnesian columns. */
export function basilicaMaxentiusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.floor, 0.05);
  // Polychrome opus sectile central nave carpet (giallo antico and red porphyry).
  s.slab(-hu * 0.74, hu * 0.76, -hv * 0.34, hv * 0.34, 0.05, p.giallo, 0.04);
  s.slab(-hu * 0.66, hu * 0.68, -hv * 0.24, hv * 0.24, 0.09, p.porphyry, 0.03);
  // Eight colossal Proconnesian marble columns framing the 3 groin-vault bays + pier walls of the 6 side barrel vaults.
  for (const u of ROW(4, -hu * 0.68, hu * 0.68)) {
    for (const side of [-1, 1] as const) {
      s.column(u, side * hv * 0.38, 0.05, 0.95, 5.6, "corinthian", p.marble, p.gilt);
      s.box(u, side * hv * 0.66, 0.05, 3.6, hv * 0.44, 4.6, p.brick);
    }
  }
  // West Apse of Constantine: 3.2 m stepped marble plinth + 8.8 m seated statue = 12.0 m total height (MC 757).
  s.box(-hu * 0.84, 0, 0.05, 12.5, 13.5, 1.6, p.trav);
  s.box(-hu * 0.84, 0, 1.65, 10.5, 11.5, 1.55, p.marble);
  s.throne(-hu * 0.84, 0, 8.8, 0, { body: p.marble, headgear: "diadem", pedestalH: 0.6, baseM: 3.2 });
  s.box(-hu * 0.70, 2.8, 3.2, 0.35, 0.35, 9.6, p.gilt); // Gilded cross-spear / labarum (Eusebius HE 9.9).
  s.box(-hu * 0.70, 2.8, 11.4, 2.2, 0.25, 0.35, p.gilt);
  // Constantinian North Apse: tribunal dais (scholarly attribution to Urban Prefect), marble chancel screen and sella curulis.
  s.box(0, -hv * 0.84, 0.05, 14, 6.6, 1.2, p.marble);
  s.throne(0, -hv * 0.84, 1.8, 90, { body: p.gilt, pedestalH: 0.3, baseM: 1.25 });
  s.wall(-7.5, -hv * 0.70, 7.5, -hv * 0.70, 0.45, 1.35, p.marble, 0.05);
  // Courtroom spectator benches, clerks' petition desks and bronze braziers along the nave and side bays.
  for (const u of [-hu * 0.42, 0, hu * 0.42]) {
    s.bench(u, -hv * 0.48, 8.5, 0.9, 0.52);
    s.bench(u, hv * 0.48, 8.5, 0.9, 0.52);
    s.counter(u, -hv * 0.60, 4.2, 0);
  }
  // Constantinian South Porch: 4 red porphyry columns fronting Via Sacra.
  for (const u of ROW(4, -9, 9)) s.column(u, hv * 0.92, 0.05, 0.65, 5.0, "corinthian", p.porphyry, p.marble);
  for (const v of [-hv * 0.22, hv * 0.22]) { s.brazier(-hu * 0.56, v, 1.5); s.brazier(hu * 0.52, v, 1.4); }
  s.label("Colossal Enthroned Constantine I (12 m acrolith, MC 757)", -hu * 0.84, 0, 12.6);
  s.label("North tribunal apse (attributed to Urban Prefect)", 0, -hv * 0.84, 3.6);
  s.label("Opus sectile nave and 8 Proconnesian marble columns", 0, 0, 2.0);
  s.label("Constantinian porphyry south porch", 0, hv * 0.92, 5.4);
  return s.faces();
}

/** Temple of Venus and Roma (Maxentian vaulted rebuild): twin back-to-back apsed cellae with Roma Aeterna and Venus Felix. */
export function templeVenusRomaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.trav, 0.05);
  for (const side of [-1, 1] as const) {
    for (const u of ROW(14, -hu * 0.88, hu * 0.88)) s.stub(u, side * hv * 0.86, 0.05, 0.48, 4.2, p.granite);
  }
  s.slab(-hu * 0.64, hu * 0.64, -hv * 0.56, hv * 0.56, 0.05, p.giallo, 0.06);
  s.wall(0, -hv * 0.50, 0, hv * 0.50, 2.4, 5.0, p.marble, 0.11);
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.54, side * hv * 0.50, hu * 0.54, side * hv * 0.50, 1.4, 4.8, p.marble, 0.11);
    for (const u of ROW(8, -hu * 0.46, hu * 0.46)) s.column(u, side * hv * 0.40, 0.11, 0.44, 4.5, "corinthian", p.porphyry, p.marble);
  }
  // West cella (Roma Aeterna) and East cella (Venus Felix) with offering tables, altars and braziers.
  for (const [sign, yaw] of [[-1, 180], [1, 0]] as const) {
    s.box(sign * 8.5, 0, 0.11, 8.5, 9.5, 1.5, p.marble);
    s.throne(sign * 8.5, 0, 6.4, yaw, { body: p.marble, headgear: "diadem", pedestalH: 0.7, baseM: 1.6 });
    s.altar(sign * 22, 0, 2.4, 1.5, 1.15);
    s.brazier(sign * 22, -3.5, 1.4); s.brazier(sign * 22, 3.5, 1.4);
    s.bench(sign * 16, -hv * 0.28, 7.0, 0.75, 0.48); s.bench(sign * 16, hv * 0.28, 7.0, 0.75, 0.48);
  }
  s.label("Roma Aeterna (west apse, reconstructed)", -8.5, 0, 8.6);
  s.label("Venus Felix (east apse, reconstructed)", 8.5, 0, 8.6);
  s.label("Porphyry wall colonnades (Maxentian rebuild)", 0, hv * 0.40, 5.0);
  return s.faces();
}

/** Baths of Trajan (Thermae Traiani): walled Natatio, 3-bay Frigidarium with 4 pools, Tepidarium, domed Caldarium, Palaestrae & libraries. */
export function thermaeTraianiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.floor, 0.05);
  // Structural bath-block walls dividing Natatio, Frigidarium, Tepidarium, Caldarium and flanking Palaestrae.
  for (const side of [-1, 1] as const) {
    s.wall(side * hu * 0.48, -hv * 0.88, side * hu * 0.48, hv * 0.84, 1.8, 4.4, p.brick, 0.05);
    s.wall(-hu * 0.48, side * hv * 0.34, hu * 0.48, side * hv * 0.34, 1.6, 4.2, p.brick, 0.05);
  }
  // North open-air Natatio swimming pool framed by marble colonnade and statuary niches.
  s.pool(-hu * 0.38, hu * 0.38, -hv * 0.84, -hv * 0.44, p.marble, p.water, 0.8);
  for (const u of ROW(8, -hu * 0.36, hu * 0.36)) s.column(u, -hv * 0.88, 0.05, 0.45, 4.2, "corinthian", p.marble, p.marble);
  // Central three-bay Frigidarium with 4 corner plunge pools, 8 grey granite columns and marble benches.
  s.slab(-hu * 0.46, hu * 0.46, -hv * 0.30, hv * 0.30, 0.05, p.giallo, 0.05);
  for (const su of [-1, 1] as const) {
    for (const sv of [-1, 1] as const) {
      s.pool(su * 16 - 6, su * 16 + 6, sv * 11 - 4.5, sv * 11 + 4.5, p.marble, p.water, 0.7);
      s.column(su * 24, sv * 12, 0.1, 0.72, 5.2, "corinthian", p.granite, p.marble);
      s.bench(su * 8, sv * 14, 7.2, 0.8, 0.48);
    }
  }
  // Tepidarium transition hall and South domed Caldarium with 3 hot alvei, labrum basin and glowing braziers.
  s.slab(-12, 12, hv * 0.36, hv * 0.48, 0.05, p.porphyry, 0.05);
  s.disc(0, hv * 0.68, Math.min(20, hv * 0.24), 0.06, p.porphyry, 24);
  s.disc(0, hv * 0.68, 4.2, 0.12, p.marble, 16); // Central marble labrum hot-water basin.
  for (const su of [-1, 1] as const) {
    s.pool(su * 11 - 5, su * 11 + 5, hv * 0.56, hv * 0.76, p.marble, p.water, 0.75);
    s.brazier(su * 6.5, hv * 0.44, 1.3);
  }
  s.pool(-7, 7, hv * 0.78, hv * 0.90, p.marble, p.water, 0.75);
  // Flanking Palaestrae (colonnades, wrestling sand rings, athlete statues, apodyteria lockers, unctorium oil jars, libraries).
  for (const side of [-1, 1] as const) {
    s.slab(side * hu * 0.54, side * hu * 0.90, -hv * 0.52, hv * 0.52, 0.05, p.coccio, 0.04);
    for (const v of ROW(8, -hv * 0.48, hv * 0.48)) s.column(side * hu * 0.54, v, 0.05, 0.4, 4.0, "corinthian", p.marble, p.marble);
    for (const v of ROW(8, -hv * 0.48, hv * 0.48)) s.column(side * hu * 0.88, v, 0.05, 0.4, 4.0, "corinthian", p.marble, p.marble);
    s.statue(side * hu * 0.72, 0, { heightM: 2.5, pose: "athlete", body: p.marble, pedestalH: 0.75, pedestalStone: p.trav, baseM: 0.1 });
    for (const v of [-hv * 0.66, -hv * 0.78]) s.bench(side * hu * 0.72, v, 10, 0.8, 0.48); // Apodyterium benches.
    s.rack(side * hu * 0.72, -hv * 0.86, 10, 0); // Changing lockers.
    for (const u of ROW(4, side * hu * 0.60, side * hu * 0.84)) s.jar(u, hv * 0.62, 0.35, 1.05); // Unctorium oil amphorae.
    s.rack(side * hu * 0.72, hv * 0.80, 11, 0); // Greek & Latin library scroll racks.
    s.bench(side * hu * 0.72, hv * 0.72, 8.5, 0.75, 0.46);
  }
  s.label("Open-air Natatio swimming pool", 0, -hv * 0.64, 2.2);
  s.label("Three-bay Frigidarium and grey granite columns", 0, 0, 5.2);
  s.label("Domed Caldarium with hot alvei and labrum", 0, hv * 0.68, 2.6);
  s.label("Palaestra, Apodyterium and Library Exedra", hu * 0.72, 0, 3.6);
  return s.faces();
}

/** Templum Pacis: enclosed four-sided marble portico, 6 garden euripi with planting beds, Cult Hall of Pax, Forma Urbis wall & libraries. */
export function templumPacisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.marble, 0.05);
  // Continuous 4-sided perimeter walls + double Corinthian portico colonnades framing the garden piazza.
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.92, side * hv * 0.90, hu * 0.92, side * hv * 0.90, 1.2, 4.4, p.trav, 0.05);
    s.wall(side * hu * 0.92, -hv * 0.90, side * hu * 0.92, hv * 0.90, 1.2, 4.4, p.trav, 0.05);
    for (const u of ROW(14, -hu * 0.78, hu * 0.78)) s.column(u, side * hv * 0.74, 0.05, 0.42, 4.2, "corinthian", p.granite, p.marble);
    for (const v of ROW(10, -hv * 0.68, hv * 0.68)) s.column(side * hu * 0.78, v, 0.05, 0.42, 4.2, "corinthian", p.granite, p.marble);
    s.bench(0, side * hv * 0.82, 16, 0.75, 0.46);
  }
  // Six marble-lined garden water channels (euripi) separated by terracotta rose-garden planter strips.
  for (const u of ROW(6, -hu * 0.56, hu * 0.56)) {
    s.pool(u - 2.6, u + 2.6, -hv * 0.52, hv * 0.30, p.marble, p.water, 0.6);
    s.box(u, -hv * 0.11, 0.08, 6.2, 2.2, 0.55, p.trav); // Marble footbridge across channel.
  }
  for (const u of ROW(5, -hu * 0.45, hu * 0.45)) s.slab(u - 2.4, u + 2.4, -hv * 0.48, hv * 0.26, 0.06, p.coccio, 0.14);
  // Greek masterpieces displayed in the piazza (Pliny NH 36.58: Basanite Nile, bronze athletes, inscribed bases).
  s.statue(-hu * 0.36, -hv * 0.11, { heightM: 2.5, pose: "draped", body: p.tufa, pedestalH: 0.9, pedestalStone: p.marble, baseM: 0.1 });
  s.statue(hu * 0.36, -hv * 0.11, { heightM: 2.3, pose: "athlete", body: p.bronze, pedestalH: 0.85, pedestalStone: p.marble, baseM: 0.1 });
  s.statue(0, -hv * 0.11, { heightM: 2.4, pose: "draped", body: p.bronze, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, baseM: 0.1 });
  // Walled Axial Cult Hall of Pax on the south flank with 6 front columns, giallo antico floor, throne & spoil tables.
  s.slab(-16, 16, hv * 0.44, hv * 0.88, 0.06, p.giallo, 0.05);
  for (const side of [-1, 1] as const) s.wall(side * 16, hv * 0.44, side * 16, hv * 0.88, 1.2, 4.6, p.brick, 0.06);
  for (const u of ROW(6, -13, 13)) s.column(u, hv * 0.44, 0.08, 0.48, 4.6, "corinthian", p.marble, p.gilt);
  s.throne(0, hv * 0.76, 4.2, 270, { body: p.marble, pedestalH: 0.85, baseM: 0.12 });
  s.altar(0, hv * 0.56, 2.2, 1.4, 1.1); s.brazier(-5, hv * 0.56, 1.3); s.brazier(5, hv * 0.56, 1.3);
  s.counter(-11, hv * 0.68, 5.5, Math.PI / 2); s.counter(11, hv * 0.68, 5.5, Math.PI / 2); // Spoils display tables.
  // Walled Southwest Forma Urbis Romae Hall + Southeast Library of Peace.
  s.wall(-hu * 0.86, hv * 0.46, -hu * 0.44, hv * 0.46, 0.9, 4.6, p.brick, 0.05);
  s.box(-hu * 0.65, hv * 0.50, 0.8, 16, 0.35, 3.6, p.marble); // Mounted incised Severan Marble Plan slabs.
  s.bench(-hu * 0.65, hv * 0.64, 10, 0.85, 0.78); // Surveyor table.
  s.wall(hu * 0.44, hv * 0.46, hu * 0.86, hv * 0.46, 0.9, 4.6, p.brick, 0.05);
  for (const v of [hv * 0.58, hv * 0.74]) s.rack(hu * 0.65, v, 12, 0); // Library scroll racks.
  s.bench(hu * 0.65, hv * 0.66, 9, 0.75, 0.46);
  s.label("Cult Hall of Pax (enthroned goddess, reconstructed)", 0, hv * 0.76, 5.0);
  s.label("Forma Urbis Romae (Severan Marble Plan wall)", -hu * 0.65, hv * 0.52, 4.8);
  s.label("Library of Peace (scroll racks)", hu * 0.65, hv * 0.66, 3.6);
  s.label("Basanite Nile and 6 garden euripi (Pliny NH 36.58)", -hu * 0.36, -hv * 0.11, 3.6);
  return s.faces();
}

/** Rotunda of Divus Romulus: circular opus sectile floor, wall niches, porphyry columns, bronze doors and statue of Romulus. */
export function rotundaRomulusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, r = Math.min(s.halfU, s.halfV) * 0.92;
  s.disc(0, 0, r, 0, p.giallo, 24);
  s.disc(0, 0, r * 0.58, 0.04, p.porphyry, 24);
  s.statue(0, -r * 0.55, { heightM: 2.5, pose: "draped", body: p.marble, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, baseM: 0.06, yawDeg: 90 });
  s.altar(0, 0.5, 1.3, 0.95, 1.05); s.brazier(-2.2, 0.5, 1.1); s.brazier(2.2, 0.5, 1.1);
  for (const side of [-1, 1] as const) {
    s.column(side * 2.4, r * 0.85, 0.04, 0.42, 4.4, "corinthian", p.porphyry, p.marble);
    s.bench(side * r * 0.62, 0, 3.2, 0.65, 0.46, Math.PI / 2);
  }
  s.label("Divus Valerius Romulus (reconstructed)", 0, -r * 0.55, 3.8);
  s.label("Original bronze doors and porphyry porch", 0, r * 0.85, 3.2);
  return s.faces();
}

/** Temple of Tellus (Carinae): hexastyle Corinthian podium temple, walled cella, cult statue, Map of Italy & archive racks. */
export function templeTellusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.trav, 0.06);
  s.slab(-hu * 0.72, hu * 0.52, -hv * 0.72, hv * 0.72, 0.06, p.giallo, 0.05);
  // Walled marble cella (west 2/3) + hexastyle Corinthian pronaos portico (east 1/3) + front steps.
  s.wall(-hu * 0.76, -hv * 0.76, -hu * 0.76, hv * 0.76, 0.95, 4.4, p.marble, 0.06);
  s.wall(-hu * 0.76, -hv * 0.76, hu * 0.44, -hv * 0.76, 0.95, 4.4, p.marble, 0.06);
  s.wall(-hu * 0.76, hv * 0.76, hu * 0.44, hv * 0.76, 0.95, 4.4, p.marble, 0.06);
  for (const v of ROW(6, -hv * 0.74, hv * 0.74)) s.column(hu * 0.72, v, 0.06, 0.38, 4.4, "corinthian", p.marble, p.gilt);
  for (const step of [0, 1, 2]) s.box(hu * (0.84 + step * 0.04), 0, 0.06, 0.55, hv * 1.35, 0.65 - step * 0.18, p.marble);
  // Cult statue of Tellus on marble podium + sacrificial altar + bronze braziers.
  s.box(-hu * 0.52, 0, 0.11, 4.2, 4.6, 0.85, p.marble);
  s.throne(-hu * 0.52, 0, 3.2, 0, { body: p.marble, pedestalH: 0.7, baseM: 0.96 });
  s.altar(hu * 0.16, 0, 1.6, 1.1, 1.05); s.brazier(hu * 0.16, -2.8, 1.2); s.brazier(hu * 0.16, 2.8, 1.2);
  // Framed Painted Map of Italy on the north cella wall (Varro RR 1.2.1) + viewing bench + archive scroll racks on south wall.
  s.box(-hu * 0.16, -hv * 0.67, 0.9, 7.6, 0.28, 2.8, p.porphyry);
  s.box(-hu * 0.16, -hv * 0.64, 1.1, 7.0, 0.18, 2.4, p.giallo);
  s.bench(-hu * 0.16, -hv * 0.44, 5.6, 0.65, 0.46);
  s.rack(-hu * 0.18, hv * 0.64, 7.2, 0); // Praetorian urban archive scroll racks.
  s.counter(-hu * 0.18, hv * 0.46, 4.8, 0);
  s.label("Seated Tellus holding grain and fruits (reconstructed)", -hu * 0.52, 0, 4.6);
  s.label("Painted Map of Italy (Varro RR 1.2.1)", -hu * 0.16, -hv * 0.64, 4.0);
  s.label("Hexastyle pronaos and archive racks", hu * 0.45, hv * 0.52, 3.6);
  return s.faces();
}

/** Porticus Liviae: 4-sided enclosed wall + double marble colonnade, vine pergolas (Pliny NH 14.11), fountain & Shrine of Concordia. */
export function porticusLiviaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.trav, 0.05);
  // Continuous perimeter portico walls + double Corinthian marble colonnade on all 4 sides.
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.92, side * hv * 0.90, hu * 0.92, side * hv * 0.90, 1.1, 4.2, p.brick, 0.05);
    s.wall(side * hu * 0.92, -hv * 0.90, side * hu * 0.92, hv * 0.90, 1.1, 4.2, p.brick, 0.05);
    for (const u of ROW(14, -hu * 0.82, hu * 0.82)) {
      s.column(u, side * hv * 0.78, 0.05, 0.36, 4.0, "corinthian", p.marble, p.marble);
      s.column(u, side * hv * 0.64, 0.05, 0.36, 4.0, "corinthian", p.marble, p.marble);
    }
    for (const v of ROW(8, -hv * 0.54, hv * 0.54)) {
      s.column(side * hu * 0.82, v, 0.05, 0.36, 4.0, "corinthian", p.marble, p.marble);
      s.column(side * hu * 0.68, v, 0.05, 0.36, 4.0, "corinthian", p.marble, p.marble);
    }
    // Planted garden beds, timber vine pergolas (Pliny NH 14.11), and promenade benches.
    s.slab(-hu * 0.54, hu * 0.54, side * hv * 0.32, side * hv * 0.52, 0.06, p.coccio, 0.14);
    for (const u of ROW(6, -hu * 0.48, hu * 0.48)) s.box(u, side * hv * 0.42, 0.2, 0.35, 0.35, 2.8, p.wood);
    s.box(0, side * hv * 0.42, 2.95, hu * 1.0, 2.8, 0.22, p.wood); // Overhead grapevine trellis.
    s.bench(0, side * hv * 0.58, 16, 0.75, 0.46);
  }
  // Central stepped marble fountain basin + columned Shrine of Concordia with altar & braziers.
  s.pool(-16, 16, -7.5, 7.5, p.marble, p.water, 0.65);
  s.box(0, 0, 0.05, 9.5, 6.8, 1.0, p.marble);
  for (const su of [-3.6, 3.6]) for (const sv of [-2.4, 2.4]) s.column(su, sv, 1.05, 0.32, 3.4, "corinthian", p.porphyry, p.gilt);
  s.statue(0, 0, { heightM: 2.8, pose: "draped", attribute: "cornucopia-rudder", body: p.marble, accent: p.gilt, pedestalH: 0.75, pedestalStone: p.marble, baseM: 1.05 });
  s.altar(8.5, 0, 1.6, 1.1, 1.05); s.brazier(8.5, -2.4, 1.15); s.brazier(8.5, 2.4, 1.15);
  s.label("Shrine of Concordia (Ovid Fasti 6.637)", 0, 0, 5.0);
  s.label("Double marble colonnade and vine pergolas (Pliny NH 14.11)", 0, hv * 0.72, 4.4);
  return s.faces();
}
