// The Oude Kerk on the Oudekerksplein, the oldest building of Amsterdam, drawn from its mapped parts: a Gothic hall
// church of three parallel aisles under steep lead roofs, the chapels along both sides and the choir round the east
// end each under a gable of its own, tall pointed windows of stone tracery between stepped brick buttresses, the little houses built against
// it (the kerkhuisjes) and the west tower: a brick shaft, then lead-clad octagonal stages with clock faces and open
// lanterns, a small cupola and the spire with its cockerel, 67 metres up.
import { illuminated, type CitySolids, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import { band, buttress, centreOf, clock, COCKEREL, colonnade, edgesOf, lathe, opening, pilaster, polygon, prism, vane, walls } from "./amsterdam-landmark-kit.ts";
import { drawMass, mappedRoof, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { OUDE_KERK_LOOK as LOOK } from "./skin-amsterdam-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;
// The tower's full height to the cockerel's feet, and the houses against the church: any part this low.
export const OUDE_KERK_TOWER = metres(67), HOUSE_TOP = 7.5;

/** The church's parts on the ground, its tower shaft among them, and the stages mapped on the shaft. */
export function oudeKerkParts(map: CityMap, b: MapBuilding): { ground: MapBuilding[]; stages: MapBuilding[]; shaft?: MapBuilding } {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const ground = pieces.filter((p) => p.base < .3), stages = pieces.filter((p) => p.base >= .3).sort((p, q) => p.base - q.base);
  const shaft = ground.filter((p) => p.top > 11 && ringArea(p.rings[0] ?? []) < 30).sort((p, q) => q.top - p.top)[0];
  return { ground, stages, ...(shaft && { shaft }) };
}

const house = (piece: MapBuilding): boolean => piece.top < HOUSE_TOP;

const style: MassStyle = {
  roof: (piece) => piece.roof === "unknown" ? { kind: "flat", rise: 0 } : mappedRoof(piece, house(piece) ? .7 : 1, house(piece) ? 1.3 : 3.8),
  wall: (piece) => house(piece) ? (piece.index % 3 ? "#5e3328" : "#73402f") : LOOK.brick,
  roofColor: (piece) => house(piece) ? LOOK.slate : LOOK.lead,
  ridge: LOOK.trim,
  dress(m, e, from, to, piece, gable) {
    if (house(piece)) {
      // A kerkhuisje: a door and small white-framed windows, on a wall tall enough to hold them.
      if (to - from < 1.2) return;
      const bays = Math.max(1, Math.floor(e.length / 1.1));
      for (let i = 0; i < bays; i++) {
        const at = (i + .5) * e.length / bays, door = i === 0 && from < .5 && e.length > 1.4;
        opening(m, e, { at, y: from + (door ? 0 : .6), width: door ? .5 : .42, height: door ? .95 : .55, head: "square",
          glass: door ? LOOK.door : illuminated(LOOK.glass, i % 3 === 1), frame: "#e6e0d2" });
      }
      return;
    }
    if (piece.top - piece.base > 11) return;
    // Buttresses between bays, a tall pointed window in each bay; a gable end gets one great window rising into it.
    const sill = from + Math.max(.9, (to - from) * .22);
    if (gable && e.length > 2.2) {
      opening(m, e, { at: e.length / 2, y: sill, width: Math.min(e.length * .55, 2.6), height: to - sill + 1.6, head: "pointed",
        glass: illuminated(LOOK.glass, piece.index % 2 === 0), frame: LOOK.stone, mullions: 3, transoms: 2, tracery: true, arcSteps: 8 });
      band(m, e, sill - .12, .12, .1, LOOK.stone);
      return;
    }
    const bays = Math.max(1, Math.round(e.length / 2.6));
    for (let i = 0; i <= bays; i++) if (i > 0 && i < bays || e.length > 4) buttress(m, e, i * e.length / bays, from, to - .1, LOOK.brick, LOOK.stone, .3);
    band(m, e, sill - .12, .12, .08, LOOK.stone);
    if (to - sill < 1.6) return;
    for (let i = 0; i < bays; i++)
      opening(m, e, { at: (i + .5) * e.length / bays, y: sill, width: Math.min(1.3, e.length / bays * .55), height: to - sill - .5, head: "pointed",
        glass: illuminated(LOOK.glass, (i + piece.index) % 3 === 0), frame: LOOK.stone, mullions: 2, transoms: 1, tracery: true });
  },
};

/** The church: its masses, then the tower over the shaft. Returns the top of the cockerel. */
export function drawOudeKerk(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { ground, stages, shaft } = oudeKerkParts(map, b);
  drawMass(m, ground, style);
  if (!shaft) return Math.max(...ground.map((p) => p.top));
  return tower(m, shaft, stages);
}

function tower(m: CitySolids, shaft: MapBuilding, stages: readonly MapBuilding[]): number {
  const ring = shaft.rings[0] ?? [], [x, z] = centreOf(ring), { lo, hi } = orientedBox(ring), side = Math.min(hi[0] - lo[0], hi[1] - lo[1]);
  const top = shaft.top;
  // The brick shaft: stone corners, string courses, narrow lancets and a balustrade round its top.
  for (const e of edgesOf(ring, .5)) {
    for (const at of [.12, e.length - .12]) pilaster(m, e, at, 0, top, .3, .08, LOOK.stone);
    for (const y of [top * .36, top * .68]) band(m, e, y, .16, .1, LOOK.stone);
    band(m, e, top - .25, .25, .18, LOOK.trim);
    for (const y of [top * .42, top * .74]) opening(m, e, { at: e.length / 2, y, width: .45, height: 1.6, head: "pointed", glass: LOOK.glass, frame: LOOK.stone });
  }
  // The first octagon, clad in lead: louvred arches, clock faces on four sides, then an open lantern.
  const first = stages[0], r1 = first ? Math.sqrt(ringArea(first.rings[0] ?? []) / 2.83) : side * .4;
  const y1 = top, y2 = y1 + metres(6.5), y3 = y2 + metres(5.5);
  const octagon = polygon(x, z, r1, 8, Math.PI / 8);
  prism(m, octagon, y1, y2, LOOK.lead, LOOK.lead);
  for (const e of edgesOf(octagon)) {
    opening(m, e, { at: e.length / 2, y: y1 + .5, width: e.length * .5, height: (y2 - y1) * .5, head: "round", glass: "#2c3236", frame: LOOK.trim });
    band(m, e, y2 - .15, .18, .12, LOOK.trim);
  }
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, n: [number, number] = [Math.cos(a), Math.sin(a)];
    clock(m, x + n[0] * r1 * .93, y2 - 1.1, z + n[1] * r1 * .93, n, .55, LOOK.dial, "#2a2e30");
  }
  colonnade(m, x, z, r1 * .92, 8, y2, y3 - y2 - .2, .16, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[r1 * .55, y2], [r1 * .55, y3 - .2]], 8, "#3a4044", Math.PI / 8);
  prism(m, polygon(x, z, r1 * 1.02, 8, Math.PI / 8), y3 - .2, y3, LOOK.trim, LOOK.lead);
  // The second, narrower lantern, a small cupola, and the spire.
  const second = stages[1], r2 = second ? Math.sqrt(ringArea(second.rings[0] ?? []) / 2.83) * .8 : r1 * .62;
  const y4 = y3 + metres(5.5), y5 = y4 + metres(3.4);
  lathe(m, x, z, [[r2 * 1.1, y3], [r2, y3 + .3]], 8, LOOK.lead, Math.PI / 8);
  colonnade(m, x, z, r2 * .9, 8, y3 + .3, y4 - y3 - .5, .12, LOOK.lead, Math.PI / 8);
  lathe(m, x, z, [[r2 * .45, y3 + .3], [r2 * .45, y4 - .2]], 8, "#3a4044", Math.PI / 8);
  lathe(m, x, z, [[r2 * 1.05, y4 - .2], [r2 * 1.05, y4], [r2 * .95, y4 + (y5 - y4) * .45], [r2 * .55, y5 - .25], [r2 * .3, y5]], 8, LOOK.lead,
    Math.PI / 8);
  const spire = OUDE_KERK_TOWER - .9;
  lathe(m, x, z, [[r2 * .3, y5], [r2 * .22, y5 + .4], [.02, spire]], 8, LOOK.lead, Math.PI / 8);
  vane(m, x, spire, z, .9, LOOK.gold, COCKEREL);
  walls(m, polygon(x, z, r2 * .3, 8, Math.PI / 8), y5, y5 + .4, LOOK.gold);
  return OUDE_KERK_TOWER + .5;
}
