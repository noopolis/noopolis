// Real architectural 2-floor cutaway interior for the AD 320 Colosseum (Amphitheatrum Flavium):
// Floor 0: 80 outer entrance piers matching the 80 facade bays, concentric annular vaulted passages, 40 radial
// travertine substructure walls, continuous elliptical arena podium wall, 15 hypogeum masonry corridors,
// 28 wooden capstan lifts (reconstructed active phase within the 80 attested vertical shafts; Smithsonian 2011 /
// Wikipedia "Colosseum" / H.-J. Beste DAI survey), partial timber-and-sand arena cutaway, and Ludus Magnus tunnel.
// Floor 1: real stepped seat rows (gradus) on every maenianum (Senatorial Podium, Maenianum Primum, lower and
// upper praecinctiones with 40 vomitoria, Maenianum Secundum Imum & Summum, Maenianum Summum in Ligneis,
// 20 radial scalaria, 40-column marble porticus, Imperial Pulvinar and Vestals box).
import type { FloorFixtures, Material, PlaceFrame } from "../../../shared/layout/index.ts";
import { openScene, type Scene } from "./rome-caelian-plan-scene.ts";

/** Outer entrance bays matching the 80 ground-floor facade arches. */
export const COLOSSEUM_ENTRANCE_BAYS = 80;
/** Reconstructed active-phase wooden lifts within the 80 vertical shafts of the hypogeum. */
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

/** Colosseum (Amphitheatrum Flavium): Floor 0 80-Bay Substructure & Hypogeum; Floor 1 Stepped Seat-Row Cavea. */
export function colosseumEsquilineFixtures(frame: PlaceFrame): FloorFixtures[] {
  const s0 = openScene(frame, false), { p } = s0;
  const rx = Math.min(s0.halfU * 0.95, 93), rz = Math.min(s0.halfV * 0.95, 77);
  const arx = Math.min(43, rx * 0.47), arz = Math.min(27, rz * 0.35);
  const cutU = -arx * 0.32;

  // Floor 0: travertine annular concourse + 80 outer entrance bay piers + 40 radial vaulted substructure walls.
  s0.disc(0, 0, Math.min(rx, rz), 0, p.trav, 48);
  for (let i = 0; i < COLOSSEUM_ENTRANCE_BAYS; i++) {
    const a = (i * Math.PI * 2) / COLOSSEUM_ENTRANCE_BAYS;
    const c = Math.cos(a), sn = Math.sin(a);
    // 80 ground-floor entrance piers between the 80 outer arches, so the four axial entrances stand open.
    const b = a + Math.PI / COLOSSEUM_ENTRANCE_BAYS;
    s0.box(Math.cos(b) * rx * 0.94, Math.sin(b) * rz * 0.94, 0.04, 1.5, 2.2, 3.8, i % 20 === 0 || i % 20 === 19 ? p.marble : p.trav, b);
    // 40 radial vaulted substructure walls carrying the cavea from the arena podium to the annular corridors.
    if (i % 2 === 0) {
      s0.wall(c * arx * 1.05, sn * arz * 1.05, c * rx * 0.87, sn * rz * 0.87, 1.0, 3.5, p.trav, 0.04);
    }
  }
  // Two concentric annular vaulted corridor walls + continuous 4 m marble arena podium wall.
  ellipseWall(s0, rx * 0.82, rz * 0.82, 40, 0.95, 3.3, p.trav, 0.04);
  ellipseWall(s0, rx * 0.66, rz * 0.66, 40, 0.95, 3.1, p.tufa, 0.04);
  ellipseWall(s0, arx * 1.03, arz * 1.03, 44, 1.4, 4.0, p.marble, 0.04);

  // Hypogeum pit floor (86 x 54 m dark masonry deck) + 15 continuous longitudinal & curved corridors.
  s0.slab(-arx * 0.98, arx * 0.98, -arz * 0.98, arz * 0.98, 0.02, p.coccio, 0.06);
  for (const side of [-1, 1] as const) {
    s0.wall(cutU, side * 2.4, arx * 0.94, side * 2.4, 0.75, 2.8, p.brick, 0.08);
  }
  for (const frac of [0.34, 0.54, 0.74, 0.90]) {
    ellipseWall(s0, arx * frac, arz * frac, 32, 0.7, 2.7, frac > 0.7 ? p.brick : p.tufa, 0.08, (u, v) =>
      u < cutU || Math.abs(v) < 3.0);
  }
  // 28 reconstructed active-phase wooden capstan lifts (14 north + 14 south) within the 80 vertical shafts.
  let liftsPlaced = 0;
  for (let i = 0; i < 14; i++) {
    const t = -0.78 + (i / 13) * 1.56;
    const u = t * arx * 0.92;
    const env = Math.sqrt(Math.max(0.08, 1 - t * t));
    for (const side of [-1, 1] as const) {
      const v = side * arz * 0.81 * env;
      s0.box(u, v, 0.08, 1.4, 1.4, 2.4, p.wood);
      s0.box(u, v, 2.48, 0.95, 0.32, 0.32, p.iron);
      liftsPlaced++;
    }
  }
  if (liftsPlaced !== COLOSSEUM_LIFT_COUNT) throw new Error(`Expected ${COLOSSEUM_LIFT_COUNT} lifts, got ${liftsPlaced}`);

  // Partial timber-and-sand arena floor cutaway on the west third + glowing subterranean braziers.
  for (const v of [-arz * 0.65, -arz * 0.35, 0, arz * 0.35, arz * 0.65]) {
    s0.wall(-arx * 0.94, v, cutU + 1.5, v, 0.5, 0.45, p.wood, 2.45);
  }
  s0.slab(-arx * 0.94, cutU, -arz * 0.82, arz * 0.82, 2.85, p.wood, 0.25);
  s0.slab(-arx * 0.92, cutU - 0.3, -arz * 0.78, arz * 0.78, 3.1, p.floor, 0.14);
  for (const side of [-1, 1] as const) {
    s0.wall(arx * 0.98, side * 2.2, rx * 0.94, side * 2.2, 0.9, 3.4, p.brick, 0.04);
    s0.brazier(arx * 0.55, side * 1.4, 1.1);
  }
  s0.label("Hypogeum: 15 corridors, 28 lifts (reconstructed in 80 shafts)", 14, -arz * 0.45, 3.8);
  s0.label("Timber-and-sand arena cutaway", -arx * 0.68, 0, 4.0);
  s0.label("Ludus Magnus tunnel", arx + 18, 0, 4.0);
  s0.label("80 entrance bays and vaulted radial passages", 0, rz * 0.82, 4.2);

  // Floor 1: Real stepped seat rows (gradus) on every maenianum, praecinctiones, 40 vomitoria, scalaria & porticus.
  const s1 = openScene(frame, false);
  s1.slab(-arx * 0.95, arx * 0.95, -arz * 0.95, arz * 0.95, 0, p.floor, 0.08);
  ellipseWall(s1, arx * 1.02, arz * 1.02, 44, 1.2, 1.25, p.marble, 0.08);
  // Distinct narrow stepped seat rows (gradus) across all four seating ranks.
  const seatRows: ReadonlyArray<readonly [number, number, number, Material]> = [
    // Senatorial Podium (2 broad marble rows)
    [0.505, 1.9, 1.25, p.marble], [0.528, 1.8, 1.55, p.marble],
    // Maenianum Primum / Ima Cavea (4 stepped marble seat rows)
    [0.555, 1.6, 1.90, p.marble], [0.578, 1.6, 2.22, p.marble], [0.601, 1.6, 2.54, p.marble], [0.624, 1.6, 2.86, p.marble],
    // Lower Praecinctio walkway + dividing balteus wall
    [0.652, 2.2, 3.00, p.trav], [0.666, 0.75, 3.65, p.marble],
    // Maenianum Secundum Imum (4 stepped travertine seat rows)
    [0.688, 1.6, 3.60, p.trav], [0.711, 1.6, 3.94, p.trav], [0.734, 1.6, 4.28, p.trav], [0.757, 1.6, 4.62, p.trav],
    // Upper Praecinctio walkway + balteus
    [0.785, 2.0, 4.75, p.marble], [0.798, 0.7, 5.30, p.marble],
    // Maenianum Secundum Summum (3 stepped travertine seat rows)
    [0.818, 1.6, 5.25, p.trav], [0.841, 1.6, 5.60, p.trav], [0.864, 1.6, 5.95, p.trav],
    // Maenianum Summum in Ligneis (2 wooden upper gallery rows + porticus walkway)
    [0.888, 1.6, 6.30, p.wood], [0.910, 1.6, 6.62, p.wood], [0.935, 2.4, 6.80, p.trav],
  ];
  for (const [frac, thick, h, mat] of seatRows) {
    ellipseWall(s1, rx * frac, rz * frac, 44, thick, h, mat, 0.06);
  }
  // 20 lower + 20 upper vomitoria portals + 20 radial scalaria stairways dividing the cavea into cunei.
  for (let i = 0; i < 20; i++) {
    const a = (i * Math.PI * 2) / 20 + Math.PI / 20;
    const c = Math.cos(a), sn = Math.sin(a);
    s1.box(c * rx * 0.665, sn * rz * 0.665, 3.05, 2.4, 2.8, 1.9, p.iron, a); // Lower praecinctio vomitorium.
    s1.box(c * rx * 0.798, sn * rz * 0.798, 4.80, 2.2, 2.6, 1.8, p.iron, a); // Upper praecinctio vomitorium.
    s1.wall(c * rx * 0.51, sn * rz * 0.51, c * rx * 0.91, sn * rz * 0.91, 0.85, 6.4, p.trav, 0.08);
  }
  // 40-column Corinthian marble porticus ringing the Summa Cavea crown.
  for (let i = 0; i < 40; i++) {
    const a = (i * Math.PI * 2) / 40;
    s1.column(Math.cos(a) * rx * 0.935, Math.sin(a) * rz * 0.935, 6.8, 0.4, 3.8, "corinthian", p.marble, p.gilt);
  }
  // Imperial Pulvinar (north minor axis) and Vestals Box (south minor axis) with braziers.
  s1.box(0, -rz * 0.52, 1.3, 13, 6.0, 1.5, p.porphyry);
  for (const u of [-5.2, -1.8, 1.8, 5.2]) s1.column(u, -rz * 0.52 + 2.4, 2.8, 0.36, 3.6, "corinthian", p.marble, p.gilt);
  s1.throne(0, -rz * 0.52, 2.4, 90, { body: p.gilt, headgear: "diadem", pedestalH: 0.4, baseM: 2.8 });
  s1.brazier(-6.2, -rz * 0.52, 1.2, 2.8); s1.brazier(6.2, -rz * 0.52, 1.2, 2.8);
  s1.box(0, rz * 0.52, 1.3, 11, 5.4, 1.2, p.marble);
  for (const u of [-4.2, 0, 4.2]) s1.column(u, rz * 0.52 - 2.2, 2.5, 0.34, 3.2, "corinthian", p.marble, p.marble);
  s1.bench(0, rz * 0.52, 7.2, 0.9, 0.5, 0, 2.5);

  s1.label("Imperial Pulvinar and Senatorial Podium", 0, -rz * 0.54, 7.2);
  s1.label("Maenianum Primum, Praecinctio and Vomitoria", rx * 0.66, 0, 5.2);
  s1.label("Maenianum Secundum, Scalaria and Porticus", -rx * 0.82, 0, 7.8);
  s1.label("Vestals Box (south podium)", 0, rz * 0.54, 6.2);

  return [s0.faces()[0]!, s1.faces()[0]!];
}
