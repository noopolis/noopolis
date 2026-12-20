// Cutaway interiors of the AD 320 Esquiline Part A monumental civic, imperial and cult buildings (pure CitySolids):
// Colosseum (2-floor walkable Hypogeum cutaway + Cavea by rank), Basilica Nova (Colossal Constantine in west apse,
// Urban Prefect north apse), Temple of Venus and Roma (back-to-back Roma Aeterna and Venus Felix), Baths of Trajan,
// Templum Pacis (Pax, Severan Marble Plan wall, Basanite Nile), Rotunda of Divus Romulus, Temple of Tellus, Porticus Liviae.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene } from "./rome-caelian-plan-scene.ts";

const ROW = (n: number, a: number, b: number): number[] =>
  Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Colosseum (Amphitheatrum Flavium): Floor 0 Hypogeum & Radial Ambulatories; Floor 1 Walkable Cavea by Rank. */
export function colosseumEsquilineFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s0 = openScene(frame, false), { p } = s0;
  const rx = Math.min(s0.halfU * 0.94, 92), rz = Math.min(s0.halfV * 0.94, 76);
  const arx = Math.min(43, rx * 0.48), arz = Math.min(27, rz * 0.36);

  // Floor 0: travertine concentric ambulatories + exposed 86 x 54 m Hypogeum corridors, lift shafts, cages & partial sand deck.
  s0.disc(0, 0, Math.min(rx, rz), 0, p.trav, 32);
  // Radial ambulatory piers ringing the outer concourse.
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24;
    s0.box(Math.cos(a) * rx * 0.82, Math.sin(a) * rz * 0.82, 0, 2.2, 4.4, 3.6, p.trav, a);
    s0.box(Math.cos(a) * rx * 0.64, Math.sin(a) * rz * 0.64, 0, 1.8, 3.6, 3.4, p.tufa, a);
  }
  // Hypogeum masonry substructure: axial central corridor + concentric elliptical tufa walls + capstan lift frames.
  s0.slab(-arx, arx, -arz, arz, 0, p.coccio, 0.06);
  for (const frac of [0.32, 0.56, 0.78, 0.96]) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI * 2) / 16;
      const u = Math.cos(a) * arx * frac, v = Math.sin(a) * arz * frac;
      if (u < -arx * 0.35) continue; // West third shows the timber-and-sand arena deck above the hypogeum.
      s0.box(u, v, 0.06, 4.6, 0.75, 2.6, frac > 0.7 ? p.brick : p.tufa, a + Math.PI / 2);
    }
  }
  for (const u of ROW(7, -arx * 0.25, arx * 0.78)) {
    for (const side of [-1, 1] as const) {
      s0.box(u, side * 4.5, 0.06, 1.4, 1.4, 2.2, p.wood); // Capstan lift shafts & trapdoor hoists.
      s0.box(u, side * (arz * 0.84), 0.06, 2.4, 1.8, 1.9, p.iron); // Perimeter beast cages.
    }
  }
  // Partial cutaway of the timber-planked & sand-covered arena floor on the west side.
  s0.slab(-arx * 0.96, -arx * 0.32, -arz * 0.85, arz * 0.85, 2.8, p.wood, 0.25);
  s0.slab(-arx * 0.94, -arx * 0.34, -arz * 0.82, arz * 0.82, 3.05, p.floor, 0.12);
  // Subterranean Ludus Magnus gladiator tunnel mouth at the east end.
  s0.box(arx + 5, 0, 0.06, 9, 4.2, 3.2, p.brick);
  s0.label("Hypogeum: 15 masonry corridors, 28 capstan lifts and beast cages", 8, 0, 3.2);
  s0.label("Timber-and-sand arena floor (cutaway)", -arx * 0.65, 0, 3.8);
  s0.label("Subterranean tunnel toward Ludus Magnus", arx + 5, 0, 3.6);
  s0.label("Vaulted travertine radial ambulatories", 0, rz * 0.78, 3.6);

  // Floor 1: Walkable Cavea & Seating by Rank (Ima Cavea senatorial podium, Pulvinar, Media Cavea equites, Summa Cavea porticus).
  const s1 = openScene(frame, false);
  for (const [tier, r0, h, mat] of [
    ["summa", 0.88, 3.2, p.trav],
    ["media", 0.72, 2.2, p.marble],
    ["ima", 0.56, 1.2, p.marble],
  ] as const) {
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      s1.box(Math.cos(a) * rx * r0, Math.sin(a) * rz * r0, 0, 6.2, 5.4, h, mat, a + Math.PI / 2);
      if (tier === "summa" && i % 2 === 0) s1.stub(Math.cos(a) * rx * 0.93, Math.sin(a) * rz * 0.93, h, 0.38, 3.2, p.marble);
    }
  }
  // Imperial Pulvinar (north minor axis) and Vestals' box (south minor axis).
  s1.box(0, -rz * 0.54, 1.2, 11, 5.2, 1.2, p.porphyry);
  s1.throne(0, -rz * 0.54, 1.8, 90, { body: p.gilt, pedestalH: 0.4, baseM: 2.4 });
  s1.box(0, rz * 0.54, 1.2, 9, 4.6, 1.0, p.marble);
  s1.label("Imperial Pulvinar and Ima Cavea (senatorial marble podium)", 0, -rz * 0.54, 4.8);
  s1.label("Media Cavea (equites and citizens)", rx * 0.72, 0, 3.4);
  s1.label("Summa Cavea and colonnaded porticus", -rx * 0.88, 0, 4.6);
  s1.label("Vestals box (south podium)", 0, rz * 0.54, 3.2);

  return [s0.faces()[0]!, s1.faces()[0]!];
}

/** Basilica of Maxentius and Constantine (Basilica Nova, AD 320): Colossal Constantine in west apse, Urban Prefect north apse, 8 Proconnesian columns. */
export function basilicaMaxentiusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.floor, 0.05);
  // Polychrome opus sectile central nave carpet (giallo antico and red porphyry).
  s.slab(-hu * 0.74, hu * 0.76, -hv * 0.34, hv * 0.34, 0.05, p.giallo, 0.04);
  s.slab(-hu * 0.66, hu * 0.68, -hv * 0.24, hv * 0.24, 0.09, p.porphyry, 0.03);
  // Eight colossal Proconnesian marble columns framing the 3 groin-vault bays.
  for (const u of ROW(4, -hu * 0.68, hu * 0.68)) {
    for (const side of [-1, 1] as const) {
      s.column(u, side * hv * 0.38, 0.05, 0.95, 5.2, "corinthian", p.marble, p.gilt);
      s.box(u, side * hv * 0.66, 0.05, 3.4, hv * 0.44, 4.2, p.brick); // Pier walls of the 6 side barrel vaults.
    }
  }
  // West Apse of Constantine: raised marble throne podium with the 12 m acrolithic Colossal Constantine I (MC 757).
  s.box(-hu * 0.84, 0, 0.05, 11, 12, 1.6, p.marble);
  s.throne(-hu * 0.84, 0, 7.2, 0, { body: p.marble, headgear: "diadem", pedestalH: 0.8, baseM: 1.65 });
  s.box(-hu * 0.72, 2.2, 1.65, 0.28, 0.28, 7.6, p.gilt); // Cross-spear / labarum (Eusebius HE 9.9).
  // Constantinian North Apse: Urban Prefect's tribunal dais, marble chancel screen and sella curulis.
  s.box(0, -hv * 0.84, 0.05, 13, 6.2, 1.1, p.marble);
  s.throne(0, -hv * 0.84, 1.6, 90, { body: p.gilt, pedestalH: 0.3, baseM: 1.15 });
  s.wall(-6.5, -hv * 0.72, 6.5, -hv * 0.72, 0.45, 1.3, p.marble, 0.05);
  // Constantinian South Porch: 4 red porphyry columns fronting Via Sacra.
  for (const u of ROW(4, -9, 9)) s.column(u, hv * 0.92, 0.05, 0.62, 4.8, "corinthian", p.porphyry, p.marble);
  s.brazier(-hu * 0.55, -hv * 0.2, 1.4); s.brazier(-hu * 0.55, hv * 0.2, 1.4);
  s.label("Colossal Enthroned Constantine I (12 m acrolith, MC 757)", -hu * 0.84, 0, 9.6);
  s.label("Urban Prefect tribunal (Constantinian north apse)", 0, -hv * 0.84, 3.4);
  s.label("Opus sectile nave and 8 Proconnesian marble columns", 0, 0, 1.8);
  s.label("Constantinian porphyry south porch", 0, hv * 0.92, 5.2);
  return s.faces();
}

/** Temple of Venus and Roma (Maxentian vaulted rebuild): twin back-to-back apsed cellae with Roma Aeterna and Venus Felix. */
export function templeVenusRomaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.trav, 0.05);
  // Flanking grey granite enclosing portico columns.
  for (const side of [-1, 1] as const) {
    for (const u of ROW(12, -hu * 0.88, hu * 0.88)) s.stub(u, side * hv * 0.86, 0.05, 0.48, 4.2, p.granite);
  }
  // Central temple platform and twin back-to-back cellae divided by the central apse wall.
  s.slab(-hu * 0.62, hu * 0.62, -hv * 0.54, hv * 0.54, 0.05, p.giallo, 0.06);
  s.wall(0, -hv * 0.48, 0, hv * 0.48, 2.2, 4.8, p.marble, 0.11);
  for (const side of [-1, 1] as const) {
    s.wall(-hu * 0.52, side * hv * 0.48, hu * 0.52, side * hv * 0.48, 1.4, 4.6, p.marble, 0.11);
    for (const u of ROW(8, -hu * 0.46, hu * 0.46)) s.column(u, side * hv * 0.4, 0.11, 0.42, 4.4, "corinthian", p.porphyry, p.marble);
  }
  // West cella (facing Forum): colossal enthroned helmeted Roma Aeterna.
  s.box(-8, 0, 0.11, 8, 9, 1.4, p.marble);
  s.throne(-8, 0, 6.2, 180, { body: p.marble, headgear: "diadem", pedestalH: 0.7, baseM: 1.5 });
  s.altar(-22, 0, 2.2, 1.4, 1.1); s.brazier(-22, -3.2, 1.3); s.brazier(-22, 3.2, 1.3);
  // East cella (facing Colosseum): colossal enthroned draped Venus Felix.
  s.box(8, 0, 0.11, 8, 9, 1.4, p.marble);
  s.throne(8, 0, 6.2, 0, { body: p.marble, headgear: "diadem", pedestalH: 0.7, baseM: 1.5 });
  s.altar(22, 0, 2.2, 1.4, 1.1); s.brazier(22, -3.2, 1.3); s.brazier(22, 3.2, 1.3);
  s.label("Roma Aeterna (west apse, reconstructed)", -8, 0, 8.4);
  s.label("Venus Felix (east apse, reconstructed)", 8, 0, 8.4);
  s.label("Porphyry wall colonnades (Maxentian rebuild)", 0, hv * 0.4, 4.8);
  return s.faces();
}

/** Baths of Trajan (Thermae Traiani): three-bay frigidarium with 4 pools, natatio, caldarium, flanking palaestrae and library exedra. */
export function thermaeTraianiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.floor, 0.05);
  // North open-air Natatio swimming pool.
  s.pool(-hu * 0.34, hu * 0.34, -hv * 0.84, -hv * 0.52, p.marble, p.water, 0.75);
  // Central three-bay Frigidarium with 4 corner plunge pools and 8 grey granite columns.
  s.slab(-hu * 0.44, hu * 0.44, -hv * 0.26, hv * 0.26, 0.05, p.giallo, 0.04);
  for (const su of [-1, 1] as const) {
    for (const sv of [-1, 1] as const) {
      s.pool(su * 14 - 5, su * 14 + 5, sv * 10 - 4, sv * 10 + 4, p.marble, p.water, 0.65);
      s.column(su * 22, sv * 11, 0.09, 0.65, 4.8, "corinthian", p.granite, p.marble);
    }
  }
  // South domed Caldarium with hot plunge alvei.
  s.disc(0, hv * 0.62, Math.min(18, hv * 0.26), 0.06, p.porphyry, 24);
  for (const su of [-1, 1] as const) s.pool(su * 9 - 4, su * 9 + 4, hv * 0.56, hv * 0.72, p.marble, p.water, 0.7);
  // Flanking sand Palaestrae with colonnades, changing benches and athletic statues.
  for (const side of [-1, 1] as const) {
    s.slab(side * hu * 0.58, side * hu * 0.88, -hv * 0.48, hv * 0.48, 0.05, p.coccio, 0.04);
    for (const v of ROW(6, -hv * 0.42, hv * 0.42)) s.stub(side * hu * 0.56, v, 0.05, 0.42, 4.0, p.marble);
    s.statue(side * hu * 0.73, 0, { heightM: 2.4, pose: "athlete", body: p.marble, pedestalH: 0.7, pedestalStone: p.trav, baseM: 0.1 });
    s.bench(side * hu * 0.72, -hv * 0.56, 7.5, 0.7, 0.48);
  }
  s.label("Open-air Natatio swimming pool", 0, -hv * 0.68, 1.8);
  s.label("Three-bay Frigidarium and grey granite columns", 0, 0, 4.8);
  s.label("Domed Caldarium with hot alvei", 0, hv * 0.62, 2.2);
  s.label("East Palaestra and apodyterium benches", hu * 0.73, 0, 3.2);
  return s.faces();
}

/** Templum Pacis: axial Cult Hall of Pax, Forma Urbis Romae marble map wall, 6 garden water channels and Basanite Nile. */
export function templumPacisFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.marble, 0.05);
  // Six marble-lined garden water channels (euripi) and Greek bronze sculptures.
  for (const u of ROW(6, -hu * 0.62, hu * 0.62)) {
    s.pool(u - 2.2, u + 2.2, -hv * 0.46, hv * 0.34, p.marble, p.water, 0.55);
  }
  s.statue(-hu * 0.36, -hv * 0.06, { heightM: 2.3, pose: "draped", body: p.tufa, pedestalH: 0.8, pedestalStone: p.marble, baseM: 0.05 });
  s.statue(hu * 0.36, -hv * 0.06, { heightM: 2.1, pose: "athlete", body: p.bronze, pedestalH: 0.7, pedestalStone: p.marble, baseM: 0.05 });
  // Axial Cult Hall of Pax on the south flank.
  s.slab(-14, 14, hv * 0.52, hv * 0.9, 0.06, p.giallo, 0.05);
  s.throne(0, hv * 0.76, 3.8, 270, { body: p.marble, pedestalH: 0.8, baseM: 0.12 });
  s.altar(0, hv * 0.56, 1.8, 1.2, 1.0);
  // Southwest Forma Urbis Romae Hall with the incised marble map mounted on the wall.
  s.wall(-hu * 0.84, hv * 0.54, -hu * 0.54, hv * 0.54, 0.7, 4.4, p.brick, 0.05);
  s.box(-hu * 0.69, hv * 0.58, 0.9, 13, 0.25, 3.2, p.marble);
  s.label("Cult Hall of Pax (enthroned goddess, reconstructed)", 0, hv * 0.76, 4.6);
  s.label("Forma Urbis Romae (Severan Marble Plan wall)", -hu * 0.69, hv * 0.58, 4.4);
  s.label("Basanite Nile and Greek bronzes (Pliny NH 36.58)", -hu * 0.36, -hv * 0.06, 3.4);
  return s.faces();
}

/** Rotunda of Divus Romulus: circular opus sectile floor, wall niches, porphyry columns, bronze doors and statue of Romulus. */
export function rotundaRomulusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, r = Math.min(s.halfU, s.halfV) * 0.92;
  s.disc(0, 0, r, 0, p.giallo, 24);
  s.disc(0, 0, r * 0.58, 0.04, p.porphyry, 24);
  s.statue(0, -r * 0.55, { heightM: 2.4, pose: "draped", body: p.marble, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, baseM: 0.06, yawDeg: 90 });
  s.altar(0, 0.5, 1.2, 0.9, 1.0);
  for (const side of [-1, 1] as const) s.column(side * 2.4, r * 0.85, 0.04, 0.42, 4.4, "corinthian", p.porphyry, p.marble);
  s.label("Divus Valerius Romulus (reconstructed)", 0, -r * 0.55, 3.6);
  s.label("Original bronze doors and porphyry porch", 0, r * 0.85, 3.0);
  return s.faces();
}

/** Temple of Tellus (Carinae): marble cella, seated Earth goddess and the painted Map of Italy (Varro RR 1.2.1). */
export function templeTellusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.9, hu * 0.9, -hv * 0.9, hv * 0.9, 0, p.marble, 0.06);
  s.throne(-hu * 0.52, 0, 2.8, 0, { body: p.marble, pedestalH: 0.8, baseM: 0.06 });
  s.altar(hu * 0.05, 0, 1.4, 1.0, 1.05); s.brazier(hu * 0.05, -2.4, 1.1); s.brazier(hu * 0.05, 2.4, 1.1);
  // Painted Map of Italy on the north cella wall (Varro, De Re Rustica 1.2.1).
  s.wall(-hu * 0.6, -hv * 0.72, hu * 0.3, -hv * 0.72, 0.6, 3.8, p.marble, 0.06);
  s.box(-hu * 0.15, -hv * 0.66, 1.0, 5.2, 0.18, 2.4, p.giallo);
  s.label("Seated Tellus holding grain and fruits (reconstructed)", -hu * 0.52, 0, 4.0);
  s.label("Painted Map of Italy (Varro RR 1.2.1)", -hu * 0.15, -hv * 0.66, 3.6);
  return s.faces();
}

/** Porticus Liviae: double marble colonnade, vine pergolas, central fountain and Shrine of Concordia. */
export function porticusLiviaeFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.94, hu * 0.94, -hv * 0.94, hv * 0.94, 0, p.trav, 0.05);
  for (const side of [-1, 1] as const) {
    for (const u of ROW(12, -hu * 0.84, hu * 0.84)) s.stub(u, side * hv * 0.76, 0.05, 0.4, 3.8, p.marble);
    s.bench(0, side * hv * 0.58, 12, 0.65, 0.45);
  }
  s.pool(-12, 12, -6, 6, p.marble, p.water, 0.55);
  s.box(0, 0, 0.05, 7, 5, 0.9, p.marble);
  s.statue(0, 0, { heightM: 2.6, pose: "draped", attribute: "cornucopia-rudder", body: p.marble, accent: p.gilt, pedestalH: 0.7, pedestalStone: p.marble, baseM: 0.95 });
  s.label("Shrine of Concordia (Ovid Fasti 6.637)", 0, 0, 4.4);
  s.label("Double marble colonnade and vine promenade", 0, hv * 0.72, 3.2);
  return s.faces();
}
