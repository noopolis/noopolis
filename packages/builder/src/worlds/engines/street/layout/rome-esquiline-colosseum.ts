// Real architectural 2-floor cutaway interior for the AD 320 Colosseum (Amphitheatrum Flavium):
// Floor 0: continuous elliptical arena podium wall, 24 radial vaulted travertine substructure walls,
// 15 hypogeum masonry corridors, 28 attested vertical capstan lift shafts (Beste 2000; Lancaster 2005),
// partial timber-and-sand arena floor cutaway, and subterranean tunnel toward Ludus Magnus.
// Floor 1: continuous elliptical maenianum seating tiers by rank (senatorial podium, Imperial Pulvinar,
// Vestals box, Maenianum Primum, praecinctio with 16 vomitoria, Maenianum Secundum with scalaria,
// Maenianum Summum in ligneis, and 36-column marble porticus).
import type { FloorFixtures, Material, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";

/** Attested count of vertical capstan lift shafts in the Flavian hypogeum (Beste 2000; Lancaster 2005). */
export const COLOSSEUM_LIFT_COUNT = 28;

function ellipseWall(
  s: Scene, rx: number, rz: number, segs: number, thick: number, h: number, mat: Material, y0 = 0,
  skip?: (u: number, v: number) => boolean,
): void {
  for (let i = 0; i < segs; i++) {
    const a0 = (i * Math.PI * 2) / segs, a1 = ((i + 1) * Math.PI * 2) / segs;
    const u0 = Math.cos(a0) * rx, v0 = Math.sin(a0) * rz;
    const u1 = Math.cos(a1) * rx, v1 = Math.sin(a1) * rz;
    if (skip && skip((u0 + u1) * 0.5, (v0 + v1) * 0.5)) continue;
    s.wall(u0, v0, u1, v1, thick, h, mat, y0);
  }
}

/** Colosseum (Amphitheatrum Flavium): Floor 0 Hypogeum & Radial Substructures; Floor 1 Walkable Cavea by Rank. */
export function colosseumEsquilineFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s0 = openScene(frame, false), { p } = s0;
  const rx = Math.min(s0.halfU * 0.94, 92), rz = Math.min(s0.halfV * 0.94, 76);
  const arx = Math.min(43, rx * 0.48), arz = Math.min(27, rz * 0.36);
  const cutU = -arx * 0.32; // West third shows the planked timber-and-sand arena floor over the hypogeum.

  // Floor 0: travertine annular concourse + 24 radial vaulted substructure walls + continuous arena podium wall.
  s0.disc(0, 0, Math.min(rx, rz), 0, p.trav, 40);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI * 2) / 24;
    const c = Math.cos(a), sn = Math.sin(a);
    // Radial vaulted travertine substructure walls from arena podium out to the outer annular arcade.
    s0.wall(c * arx * 1.06, sn * arz * 1.06, c * rx * 0.88, sn * rz * 0.88, 1.35, 3.6, p.trav, 0.04);
    // Outer engaged arcade piers along the perimeter ambulatory.
    s0.box(c * rx * 0.93, sn * rz * 0.93, 0.04, 2.0, 2.6, 3.8, p.marble, a);
  }
  // Concentric annular dividing walls (outer & inner vaulted ambulatories) + continuous 4 m arena podium wall.
  ellipseWall(s0, rx * 0.72, rz * 0.72, 32, 1.1, 3.2, p.tufa, 0.04);
  ellipseWall(s0, arx * 1.03, arz * 1.03, 40, 1.5, 4.0, p.marble, 0.04);

  // Hypogeum pit floor (86 x 54 m dark tufa masonry deck) + 15 continuous longitudinal & curved corridors.
  s0.slab(-arx * 0.98, arx * 0.98, -arz * 0.98, arz * 0.98, 0.02, p.coccio, 0.06);
  // Central axial service corridor (2 parallel tufa/brick walls along the E-W major axis).
  for (const side of [-1, 1] as const) {
    s0.wall(cutU, side * 2.4, arx * 0.94, side * 2.4, 0.8, 2.8, p.brick, 0.08);
  }
  // 3 concentric pairs of curved elliptical corridor walls on north and south (15 corridors total).
  for (const frac of [0.34, 0.54, 0.74, 0.90]) {
    ellipseWall(s0, arx * frac, arz * frac, 32, 0.75, 2.7, frac > 0.7 ? p.brick : p.tufa, 0.08, (u, v) =>
      u < cutU || Math.abs(v) < 3.0);
  }
  // Exactly 28 attested vertical capstan lift shafts (14 north + 14 south along the outer hypogeum perimeter).
  let liftsPlaced = 0;
  for (let i = 0; i < 14; i++) {
    const t = -0.78 + (i / 13) * 1.56;
    const u = t * arx * 0.92;
    const env = Math.sqrt(Math.max(0.08, 1 - t * t));
    for (const side of [-1, 1] as const) {
      const v = side * arz * 0.81 * env;
      // Timber elevator shaft frame + iron capstan winch cap.
      s0.box(u, v, 0.08, 1.45, 1.45, 2.4, p.wood);
      s0.box(u, v, 2.48, 1.0, 0.35, 0.35, p.iron);
      liftsPlaced++;
    }
  }
  if (liftsPlaced !== COLOSSEUM_LIFT_COUNT) throw new Error(`Expected ${COLOSSEUM_LIFT_COUNT} lifts, got ${liftsPlaced}`);

  // Partial timber-and-sand arena floor cutaway on the west third, resting on exposed timber joists.
  for (const v of [-arz * 0.65, -arz * 0.35, 0, arz * 0.35, arz * 0.65]) {
    s0.wall(-arx * 0.94, v, cutU + 1.5, v, 0.55, 0.45, p.wood, 2.45);
  }
  s0.slab(-arx * 0.94, cutU, -arz * 0.82, arz * 0.82, 2.85, p.wood, 0.25);
  s0.slab(-arx * 0.92, cutU - 0.3, -arz * 0.78, arz * 0.78, 3.1, p.floor, 0.14);

  // Subterranean east tunnel toward Ludus Magnus (gladiator entry passage).
  for (const side of [-1, 1] as const) s0.wall(arx * 0.98, side * 2.2, rx * 0.94, side * 2.2, 0.9, 3.4, p.brick, 0.04);
  s0.label(`Hypogeum: 15 masonry corridors and ${COLOSSEUM_LIFT_COUNT} capstan lift shafts (Beste 2000)`, 12, 0, 3.6);
  s0.label("Timber-and-sand arena floor (cutaway)", -arx * 0.65, 0, 3.9);
  s0.label("Subterranean tunnel toward Ludus Magnus", arx + 12, 0, 3.8);
  s0.label("Vaulted travertine radial substructures", 0, rz * 0.76, 4.0);

  // Floor 1: Continuous elliptical Cavea by Rank on vaulted substructures, with Podium, Vomitoria, Scalaria & Porticus.
  const s1 = openScene(frame, false);
  // Central arena sand floor framed by the 4 m senatorial marble podium wall.
  s1.slab(-arx * 0.95, arx * 0.95, -arz * 0.95, arz * 0.95, 0, p.floor, 0.08);
  ellipseWall(s1, arx * 1.02, arz * 1.02, 40, 1.4, 1.3, p.marble, 0.08);
  // Continuous concentric elliptical maenianum seating tiers (no gaps).
  const tiers: ReadonlyArray<readonly [number, number, number, Material]> = [
    [0.52, 5.4, 1.3, p.marble],  // Senatorial Podium
    [0.59, 5.2, 1.9, p.marble],  // Maenianum Primum (Ima Cavea, equites)
    [0.65, 5.0, 2.5, p.marble],  // Maenianum Primum upper
    [0.72, 4.8, 3.2, p.trav],    // Maenianum Secundum Imum (citizens)
    [0.78, 4.8, 3.9, p.trav],    // Maenianum Secundum Summum
    [0.85, 4.6, 4.6, p.wood],    // Maenianum Summum in Ligneis (wooden upper gallery)
    [0.91, 4.2, 5.1, p.trav],    // Porticus walkway crown
  ];
  for (const [frac, thick, h, mat] of tiers) {
    ellipseWall(s1, rx * frac, rz * frac, 40, thick, h, mat, 0.06);
  }
  // Praecinctio dividing wall + 16 dark recessed vomitoria portals + 16 radial scalaria stairways.
  ellipseWall(s1, rx * 0.685, rz * 0.685, 40, 0.85, 3.4, p.marble, 0.06);
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI * 2) / 16 + Math.PI / 16;
    const c = Math.cos(a), sn = Math.sin(a);
    // Vomitorium portal opening onto the praecinctio walkway.
    s1.box(c * rx * 0.70, sn * rz * 0.70, 2.7, 2.6, 3.2, 2.2, p.iron, a);
    // Radial scalaria stair spine climbing through the cunei.
    s1.wall(c * rx * 0.53, sn * rz * 0.53, c * rx * 0.87, sn * rz * 0.87, 1.1, 4.7, p.trav, 0.08);
  }
  // 36-column Corinthian marble porticus ringing the Summa Cavea crown.
  for (let i = 0; i < 36; i++) {
    const a = (i * Math.PI * 2) / 36;
    s1.column(Math.cos(a) * rx * 0.91, Math.sin(a) * rz * 0.91, 5.1, 0.42, 3.8, "corinthian", p.marble, p.gilt);
  }
  // Imperial Pulvinar (north minor axis: porphyry podium, 4 Corinthian columns, gilt imperial throne).
  s1.box(0, -rz * 0.52, 1.3, 13, 6.2, 1.4, p.porphyry);
  for (const u of [-5.2, -1.8, 1.8, 5.2]) s1.column(u, -rz * 0.52 + 2.4, 2.7, 0.36, 3.6, "corinthian", p.marble, p.gilt);
  s1.throne(0, -rz * 0.52, 2.4, 90, { body: p.gilt, headgear: "diadem", pedestalH: 0.4, baseM: 2.7 });
  // Vestals and Urban Prefect Box (south minor axis: white marble loggia with columns and benches).
  s1.box(0, rz * 0.52, 1.3, 11, 5.6, 1.2, p.marble);
  for (const u of [-4.2, 0, 4.2]) s1.column(u, rz * 0.52 - 2.2, 2.5, 0.34, 3.2, "corinthian", p.marble, p.marble);
  s1.bench(0, rz * 0.52, 7.2, 0.9, 0.5);

  s1.label("Imperial Pulvinar and Senatorial Podium", 0, -rz * 0.52, 6.6);
  s1.label("Maenianum Primum and Praecinctio with 16 Vomitoria", rx * 0.66, 0, 4.6);
  s1.label("Maenianum Secundum, Scalaria and Summa Cavea Porticus", -rx * 0.84, 0, 6.2);
  s1.label("Vestals Box (south podium)", 0, rz * 0.52, 5.8);

  return [s0.faces()[0]!, s1.faces()[0]!];
}
