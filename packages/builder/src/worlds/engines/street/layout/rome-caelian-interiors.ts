// Cutaway interiors of the AD 320 Caelian and Lateran cult and market buildings (pure CitySolids): the Lateran basilica
// in its last building season (five aisles, silver fastigium, altar and cathedra, the unpaved east end with its masons),
// the baptistery (porphyry columns round the font), the Claudium temple cella with the colossal Divus Claudius, the
// Macellum Magnum (stalls, fish pond, tholos), the twin cellae of Honos and Virtus, the Basilica Hilariana, the tombs.
// Every statue carries the label of what is attested and what is reconstructed. Zero pews, desks or monitors.
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";

const ROW = (n: number, a: number, b: number): number[] => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

/** Constantinian Lateran basilica: nave and four aisles in colonnades, apse, ciborium and silver fastigium, unfinished east end. */
export function lateranFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, hu = s.halfU, hv = s.halfV;
  const apse = -hu + 14, naveV = hv * 0.435, innerV = hv * 0.66, workU = hu * 0.12, cut = 4.5;
  s.slab(apse, workU, -naveV, naveV, 0, p.giallo, 0.05);
  s.slab(apse + 3, workU - 3, -naveV + 3, naveV - 3, 0.05, p.porphyry, 0.03);
  for (const side of [-1, 1]) {
    s.slab(apse, workU, side * naveV, side * hv, 0, p.floor, 0.04);
    for (const v of [naveV, innerV]) for (const u of ROW(Math.round((workU - apse) / 6.4), apse + 3, workU - 2)) s.stub(u, side * v, 0, 0.5, cut, v === naveV ? p.granite : p.marble);
  }
  // The unfinished east end: bare earth, column drums stacked, a mortar trough and the masons' benches.
  s.slab(workU, hu, -hv, hv, 0, p.coccio, 0.04);
  for (const u of ROW(4, workU + 5, hu - 8)) for (const side of [-1, 1]) { s.stub(u, side * naveV, 0, 0.5, 1.6, p.granite); s.stub(u + 2, side * innerV, 0, 0.5, 0.9, p.marble); }
  s.stack(hu - 6, -hv * 0.7, 4.6, 1.2, 1.2, p.brick, 5);
  s.stack(hu - 6, hv * 0.7, 4.6, 1.2, 1.0, p.wood, 4);
  s.bench(workU + 8, -hv * 0.45, 3.2, 0.9, 0.9); s.box(workU + 8, -hv * 0.45, 0.9, 1.2, 0.9, 0.5, p.marble);
  s.box(workU + 14, hv * 0.4, 0, 3.0, 1.5, 0.6, p.lime);
  s.label("Unfinished east end: masons, mortar and column drums", workU + 10, 0, 2.4);
  // Apse with its stepped bench (synthronon) and the bishop's cathedra on the axis, and the altar under a silver ciborium.
  for (let i = 0; i < 9; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / 8, u = apse - Math.cos(a - Math.PI) * 0 + 11 * Math.cos(a), v = 11 * Math.sin(a);
    if (i % 2 === 0) s.box(u, v, 0, 1.6, 1.0, 0.5, p.marble, s.heading(Math.cos(a), Math.sin(a)) - s.heading(1, 0) + Math.PI / 2);
  }
  s.throne(apse - 9.2, 0, 1.4, 0, { body: p.marble, pedestalH: 0.9 });
  s.altar(apse + 9, 0, 2.4, 1.3, 1.1);
  for (const [du, dv] of [[-1.6, -1.4], [1.6, -1.4], [-1.6, 1.4], [1.6, 1.4]] as const) s.column(apse + 9 + du, dv, 0, 0.22, 3.6, "corinthian", p.gilt, p.gilt);
  s.box(apse + 9, 0, 3.6, 4.0, 3.6, 0.35, p.gilt);
  s.label("Altar under the ciborium (reconstructed)", apse + 9, 0, 3.4);
  s.label("Cathedra in the apse", apse - 9.2, 0, 2.2);
  // The fastigium: a silver architrave on four piers across the chancel, the Saviour and the apostles facing the nave.
  const fu = apse + 17;
  s.box(fu, 0, 2.0, 0.9, 2 * naveV * 0.9, 0.4, p.marble);
  s.box(fu, 0, 3.6, 0.8, 2 * naveV * 0.9, 0.4, p.gilt);
  for (const v of ROW(13, -naveV * 0.82, naveV * 0.82)) {
    s.statue(fu + 0.2, v, { heightM: v === 0 ? 2.2 : 1.5, pose: "draped", attribute: Math.abs(v) < 0.1 ? "scroll" : "none", body: p.gilt, accent: p.gilt, baseM: 2.4, yawDeg: 0 });
  }
  s.label("Fastigium: silver Saviour and twelve apostles (Liber Pontificalis, reconstructed)", fu, 0, 4.4);
  for (const side of [-1, 1]) for (const u of ROW(4, apse + 4, workU - 4)) { s.box(u, side * naveV * 0.55, 0, 0.14, 0.14, 1.7, p.bronze); s.box(u, side * naveV * 0.55, 1.7, 0.4, 0.4, 0.18, p.gilt); s.brazier(u + 0.9, side * naveV * 0.55, 0.8); }
  return s.faces();
}

/** The baptistery: eight porphyry columns round a sunk font, the silver lamb and the water-stags (Liber Pontificalis). */
export function baptisteryFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, "east"), { p } = s, r = Math.min(s.halfU, s.halfV);
  s.disc(0, 0, r * 0.95, 0, p.floor);
  s.disc(0, 0, 3.7, 0.02, p.marble, 28);
  s.disc(0, 0, 3.2, 0.5, p.water, 28);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    s.column(Math.cos(a) * 6.6, Math.sin(a) * 6.6, 0, 0.45, 4.2, "corinthian", p.porphyry, p.gilt);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i * 2 * Math.PI) / 7;
    s.box(Math.cos(a) * 3.0, Math.sin(a) * 3.0, 0.5, 0.35, 0.35, 0.6, p.gilt);
  }
  s.statue(0, -0.4, { heightM: 1.0, pose: "standing", attribute: "none", body: p.gilt, accent: p.gilt, baseM: 0.5, pedestalH: 0.5, pedestalStone: p.porphyry });
  s.statue(r * 0.7, 0, { heightM: 1.5, pose: "draped", body: p.gilt, accent: p.gilt, pedestalH: 0.6, pedestalStone: p.marble, yawDeg: 180 });
  s.label("Font, the golden lamb and seven silver stags (reconstructed from the Liber Pontificalis)", 0, 0, 2.0);
  s.label("Eight porphyry columns (reconstructed)", r * 0.6, r * 0.5, 4.4);
  return s.faces();
}

/** The cella of the Divus Claudius temple on the Claudium terrace: colossal enthroned Claudius, altar, portico stubs, basin. */
export function claudiumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV, tv = -hv + 34;
  s.slab(-hu * 0.9, hu * 0.9, -hv * 0.9, hv * 0.9, 0, p.floor, 0.04);
  s.slab(-26, 26, tv - 14, tv + 14, 0.05, p.giallo, 0.04);
  for (const u of ROW(8, -24, 24)) for (const side of [-1, 1]) s.stub(u, tv + side * 13.5, 0, 0.6, 4.5, p.marble);
  s.box(0, tv - 8, 0.05, 11, 6, 0.8, p.marble);
  s.throne(0, tv - 8, 5.2, 90, { headgear: "diadem", pedestalH: 0.8, baseM: 0.85 });
  s.altar(0, tv + 2, 2.2, 1.4, 1.1);
  s.brazier(-3, tv + 2, 1.4); s.brazier(3, tv + 2, 1.4);
  s.label("Colossal Divus Claudius (reconstructed from Suetonius and the Vatican Jupiter type)", 0, tv - 8, 6.4);
  s.pool(-hu * 0.55, hu * 0.55, hv * 0.3 - 1.8, hv * 0.3 + 1.8, p.marble, p.water, 0.6);
  s.label("Axial water basin of the garden terrace", 0, hv * 0.3, 1.4);
  for (const v of [-hv + 9.5, hv - 9.5]) for (const u of ROW(12, -hu + 9.5, hu - 9.5)) s.stub(u, v, 0, 0.62, 4.5, p.marble);
  return s.faces();
}

/** The Macellum Magnum: shop counters round the court, a fish pond ring and a tholos with Mercury, stalls of fruit and fish. */
export function macellumFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
  s.slab(-hu * 0.9, hu * 0.9, -hv * 0.9, hv * 0.9, 0, p.floor, 0.04);
  for (const side of [-1, 1]) {
    for (const u of ROW(7, -hu + 9, hu - 9)) { s.counter(u, side * (hv - 8.5), 3.4, 0); s.stack(u + 1.5, side * (hv - 4.5), 1.2, 0.9, 0.9, p.wood, 3); }
    for (const v of ROW(7, -hv + 14, hv - 14)) { s.counter(side * (hu - 8.5), v, 3.4, Math.PI / 2); s.jar(side * (hu - 4.5), v, 0.32, 1.0); }
  }
  s.disc(0, 0, 15.5, 0.02, p.trav, 28);
  s.disc(0, 0, 14.0, 0.5, p.water, 28);
  s.disc(0, 0, 10.5, 0.55, p.marble, 28);
  s.statue(0, 0, { heightM: 2.4, pose: "standing", attribute: "cornucopia-rudder", body: p.bronze, accent: p.gilt, pedestalH: 1.2, pedestalStone: p.marble, baseM: 0.55 });
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; s.column(Math.cos(a) * 9.6, Math.sin(a) * 9.6, 0.55, 0.42, 5.8, "corinthian", p.marble, p.trav); }
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.3; s.box(Math.cos(a) * 12.4, Math.sin(a) * 12.4, 0.1, 1.6, 0.8, 0.5, p.wood, a); }
  s.label("Tholos with a bronze figure of Mercury (typological reconstruction)", 0, 0, 3.8);
  s.label("Fish pond ring and the fish and fruit counters", 12.4, 0, 1.4);
  s.label("Shop counters with Dressel amphorae along the colonnade", -hu + 9, hv - 8.5, 1.6);
  return s.faces();
}

/** Temple of Honos and Virtus: twin cellae on one podium, each with its bronze cult statue and a Syracusan spoil row. */
export function honosVirtusFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV, podium = 3.4;
  s.slab(-hu, hu, -hv, hv, 0, p.trav, 0.05);
  s.box(-hu * 0.1, 0, 0, hu * 1.8, 2 * hv, podium, p.trav);
  s.slab(-hu * 0.9, hu * 0.7, -hv * 0.9, hv * 0.9, podium, p.marble, 0.1);
  const wall = (u0: number, v0: number, u1: number, v1: number): void => s.wall(u0, v0, u1, v1, 0.9, 4.2, p.marble, podium);
  wall(-hu * 0.7, -hv * 0.7, -hu * 0.7, hv * 0.7); wall(-hu * 0.7, -hv * 0.7, hu * 0.2, -hv * 0.7); wall(-hu * 0.7, hv * 0.7, hu * 0.2, hv * 0.7);
  wall(-hu * 0.7, 0, hu * 0.2, 0); wall(hu * 0.2, -hv * 0.7, hu * 0.2, -1.6); wall(hu * 0.2, 1.6, hu * 0.2, hv * 0.7);
  for (const [v, name, attr, head] of [[-hv * 0.35, "Honos, laurelled, with cornucopia and spear", "cornucopia-rudder", "none"], [hv * 0.35, "Virtus, helmeted, with parazonium and spear", "spear", "helmet"]] as const) {
    s.statue(-hu * 0.45, v, { heightM: 2.8, pose: head === "helmet" ? "armed" : "standing", attribute: attr, headgear: head, body: p.bronze, accent: p.gilt, pedestalH: 0.9, pedestalStone: p.marble, baseM: podium + 0.1, yawDeg: 0 });
    s.altar(-hu * 0.1, v, 1.2, 0.9, 1.0);
    s.label(name + " (reconstructed from the coinage)", -hu * 0.45, v, podium + 4.2);
  }
  for (const u of ROW(4, -hu * 0.5, hu * 0.1)) { s.statue(u, -hv * 0.62, { heightM: 1.6, pose: "athlete", body: p.bronze, pedestalH: 0.5, pedestalStone: p.trav, baseM: podium + 0.1, yawDeg: 90 }); }
  s.label("Spoils of Syracuse set up by Marcellus (Livy 25.40, attested)", -hu * 0.3, -hv * 0.62, podium + 2.4);
  for (const side of [-1, 1]) for (const v of ROW(4, 1.2, hv - 1.2)) s.stub(hu * 0.7 - 0.6, side * v, podium, 0.5, 4.2, p.marble);
  return s.faces();
}

/** Basilica Hilariana: a hall of the Great Mother's priests: Cybele on her lion throne, Attis, the pine and the tympana. */
export function hilarianaFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV, podium = 1.8;
  s.slab(-hu, hu, -hv, hv, 0, p.trav, 0.05);
  s.slab(-hu * 0.8, hu * 0.5, -hv * 0.8, hv * 0.8, podium * 0.5, p.floor, 0.05);
  s.throne(-hu * 0.55, 0, 2.6, 0, { headgear: "modius", pedestalH: 0.7, baseM: podium * 0.5 });
  s.box(-hu * 0.55 + 1.6, -1.1, podium * 0.5, 0.8, 0.5, 0.5, p.gilt); s.box(-hu * 0.55 + 1.6, 1.1, podium * 0.5, 0.8, 0.5, 0.5, p.gilt);
  s.statue(-hu * 0.2, hv * 0.45, { heightM: 1.7, pose: "draped", attribute: "none", headgear: "none", body: p.marble, accent: p.gilt, pedestalH: 0.6, pedestalStone: p.trav, baseM: podium * 0.5, yawDeg: 270 });
  for (const v of [-hv * 0.5, hv * 0.5]) s.bench(hu * 0.1, v, hu * 0.8, 0.6, 0.45);
  s.altar(-hu * 0.05, 0, 1.4, 1.0, 1.1); s.brazier(-hu * 0.05 + 1.4, 0, 1.2);
  for (let i = 0; i < 5; i++) s.box(hu * 0.3 + i * 0.5, -hv * 0.65, 0.5, 0.7, 0.07, 0.7, p.bronze);
  s.label("Cybele enthroned between lions (typological reconstruction)", -hu * 0.55, 0, 3.8);
  s.label("Attis with his pine and the priests' tympana", hu * 0.3, -hv * 0.65, 1.4);
  return s.faces();
}

/** Tomb of the Scipios and the Columbarium of Pomponius Hylas: peperino sarcophagi in the rock; wall niches for urns. */
export function tombFixtures(kind: "scipios" | "hylas"): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame) => {
    const s: Scene = openScene(frame, false), { p } = s, hu = s.halfU, hv = s.halfV;
    s.slab(-hu * 0.95, hu * 0.95, -hv * 0.95, hv * 0.95, 0, p.tufa, 0.05);
    if (kind === "scipios") {
      for (const v of [-hv * 0.45, hv * 0.45]) s.box(-hu * 0.3, v, 0, hu * 1.1, 1.0, 1.6, p.tufa, 0);
      for (const [u, v] of [[-hu * 0.5, 0], [0, -hv * 0.2], [hu * 0.25, hv * 0.15]] as const) {
        s.box(u, v, 0.05, 2.5, 1.1, 1.1, p.tufa); s.box(u, v, 1.15, 2.7, 1.2, 0.2, p.tufa);
      }
      s.label("Peperino sarcophagus of L. Cornelius Scipio Barbatus (excavated 1780, in situ in AD 320)", -hu * 0.5, 0, 1.8);
      s.label("Family sarcophagi and the Saturnine verses on the lintel", hu * 0.25, hv * 0.15, 1.8);
    } else {
      for (const side of [-1, 1]) for (const row of [0.6, 1.4, 2.2]) for (const u of ROW(Math.max(3, Math.floor(hu * 1.6)), -hu * 0.8, hu * 0.8)) s.box(u, side * (hv - 0.5), row, 0.5, 0.2, 0.55, p.plaster);
      s.altar(0, 0, 1.0, 0.8, 0.9);
      s.label("Niches (ollae) for the ashes of the freedmen and slaves of the household", 0, hv - 0.5, 2.0);
    }
    return s.faces();
  };
}
