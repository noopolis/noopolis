// The Zuiderkerk (Hendrick de Keyser, 1603 to 1611), the city's first church built for the Reformed faith, drawn from
// its mapped parts: a brick hall banded in sandstone under one great slate roof with a row of gabled dormers along each
// side, tall traceried windows between pilasters and a great window in each gable end. Its tower, about 60 metres: a
// square brick shaft with stone quoins and bands, an octagonal sandstone stage with its four clock faces and corner
// pinnacles, an open lantern of columns, and the dark grey spire swelling over it, crowned by an orb and a vane.
import { illuminated, type CitySolids, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import {
  band, centreOf, clock, COCKEREL, colonnade, dormer, edgesOf, lathe, onEdge, opening, pilaster, polygon, portal, prism, vane, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ZUIDERKERK_LOOK as LOOK } from "./skin-amsterdam-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;
export const ZUIDERTOREN_TOP = metres(60);

/** The church's parts: its tower shaft (the small tall one), its hall (the largest) and the roof mapped over it. */
export function zuiderkerkParts(map: CityMap, b: MapBuilding): { hall: MapBuilding; ridge: number; shaft?: MapBuilding } {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const shaft = pieces.filter((p) => ringArea(p.rings[0] ?? []) < 40 && p.top > 8).sort((p, q) => q.top - p.top)[0];
  const hall = pieces.filter((p) => p !== shaft).sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []))[0] ?? b;
  // The roof mapped as its own narrower part sets the ridge.
  const ridge = Math.max(hall.top + metres(8), ...pieces.filter((p) => p !== shaft && p !== hall).map((p) => p.top));
  return { hall, ridge, ...(shaft && { shaft }) };
}

function hallStyle(ridge: number, hall: MapBuilding): MassStyle {
  const { lo, hi } = orientedBox(hall.rings[0] ?? []), half = (hi[1] - lo[1]) / 2, rise = ridge - hall.top;
  return {
    roof: () => ({ kind: "ridge", rise }), wall: () => LOOK.brick, roofColor: () => LOOK.slate, ridge: LOOK.lead,
    dress(m, e, from, to, piece, gable) {
      for (let y = from + metres(2.5); y < to - .4; y += metres(2.5)) band(m, e, y, .1, .05, LOOK.stone);
      band(m, e, to - .25, .25, .18, LOOK.stone);
      for (const at of [.15, e.length - .15]) pilaster(m, e, at, from, to - from, .34, .1, LOOK.stone);
      if (gable) return gableEnd(m, e, from, to, rise);
      const bays = Math.max(2, Math.round(e.length / metres(7))), bay = e.length / bays;
      for (let i = 1; i < bays; i++) pilaster(m, e, i * bay, from, to - from, .3, .12, LOOK.stone);
      for (let i = 0; i < bays; i++) {
        opening(m, e, { at: (i + .5) * bay, y: from + metres(3), width: Math.min(metres(3.4), bay * .5), height: to - from - metres(4.5),
          head: "pointed", glass: illuminated(LOOK.glass, (i + piece.index) % 3 === 1), frame: LOOK.stone, mullions: 2, transoms: 2, tracery: true });
        dormer(m, e, (i + .5) * bay, to, rise / half, Math.min(metres(3), bay * .45), metres(2.4), LOOK.brick, LOOK.slate, LOOK.glass, LOOK.stone);
      }
    },
  };
}

// A gable end: a door, a great window over it rising into the gable, stone bands across the gable.
function gableEnd(m: CitySolids, e: Edge, from: number, to: number, rise: number): void {
  portal(m, e, e.length / 2, from, metres(2.6), metres(4.6), LOOK.stone, LOOK.door);
  opening(m, e, { at: e.length / 2, y: from + metres(7), width: Math.min(e.length * .4, metres(5.5)), height: to - from - metres(7) + rise * .4,
    head: "pointed", glass: LOOK.glass, frame: LOOK.stone, mullions: 3, transoms: 2, tracery: true, arcSteps: 8 });
  for (const t of [.55, .75]) band(m, e, to + rise * t, .12, .08, LOOK.stone, e.length / 2 * t * .95, e.length - e.length / 2 * t * .95);
  const [x, z] = onEdge(e, e.length / 2, .05);
  lathe(m, x, z, [[.2, to + rise - .1], [.2, to + rise + .25], [0, to + rise + 1.1]], 4, LOOK.stone, Math.PI / 4);
}

/** The church and its tower. Returns the vane's tip. */
export function drawZuiderkerk(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { hall, ridge, shaft } = zuiderkerkParts(map, b);
  // The hall's mapped height is its eave: its mass stands to the ridge, so its walls reach that eave under the roof.
  drawMass(m, [{ ...hall, top: ridge }], hallStyle(ridge, hall));
  return shaft ? tower(m, shaft) : ridge;
}

function tower(m: CitySolids, shaft: MapBuilding): number {
  const ring = shaft.rings[0] ?? [], [x, z] = centreOf(ring), { u, lo, hi } = orientedBox(ring), side = Math.min(hi[0] - lo[0], hi[1] - lo[1]);
  const phase = Math.atan2(u[1], u[0]), top = shaft.top;
  // The square brick shaft: stone quoins and bands, a round-headed louvre each side near the top, a balustrade.
  prism(m, ring, 0, top, LOOK.brick, LOOK.lead);
  for (const e of edgesOf(ring, .5)) {
    for (let y = metres(3); y < top - .5; y += metres(3)) band(m, e, y, .14, .06, LOOK.stone);
    for (const at of [.16, e.length - .16]) pilaster(m, e, at, 0, top, .32, .08, LOOK.stone);
    opening(m, e, { at: e.length / 2, y: top - metres(8), width: metres(2), height: metres(5), head: "round", glass: "#2b2a28", frame: LOOK.stone });
    band(m, e, top - .3, .3, .22, LOOK.stone);
  }
  // The octagonal stone stage with the clocks on four of its faces, pinnacles on the square's corners.
  const r1 = side * .46, y1 = top, y2 = y1 + metres(9), oct = polygon(x, z, r1, 8, phase + Math.PI / 8);
  prism(m, oct, y1, y2, LOOK.stone, LOOK.lead);
  edgesOf(oct).forEach((e, i) => {
    opening(m, e, { at: e.length / 2, y: y1 + metres(1), width: e.length * .5, height: metres(4.2), head: "round", glass: "#2c2b29", frame: LOOK.trim });
    if (i % 2 === 0) {
      const [cx, cz] = onEdge(e, e.length / 2);
      clock(m, cx, y2 - metres(2.2), cz, e.n, metres(1.4), LOOK.dial, LOOK.gold);
    }
    band(m, e, y2 - .22, .22, .2, LOOK.trim);
  });
  for (const [cx, cz] of polygon(x, z, side * .62, 4, phase + Math.PI / 4))
    lathe(m, cx, cz, [[.18, y1], [.18, y1 + .3], [0, y1 + 1.5]], 4, LOOK.stone, phase);
  // The open lantern of columns, then the dark spire swelling over it, the orb and the vane.
  const r2 = r1 * .78, y3 = y2 + metres(7);
  lathe(m, x, z, [[r2 * 1.12, y2], [r2 * 1.12, y2 + .3]], 8, LOOK.lead, Math.PI / 8 + phase);
  colonnade(m, x, z, r2, 8, y2 + .3, y3 - y2 - .55, .16, LOOK.lead, Math.PI / 8 + phase);
  lathe(m, x, z, [[r2 * .55, y2 + .3], [r2 * .55, y3 - .25]], 8, "#2e3236", Math.PI / 8 + phase);
  const tip = ZUIDERTOREN_TOP - 1;
  lathe(m, x, z, [[r2 * 1.15, y3 - .25], [r2 * 1.15, y3], [r2 * .95, y3 + .9], [r2 * .55, y3 + 2.2], [r2 * .6, y3 + 3], [r2 * .25, y3 + 4.2],
    [.06, tip - .4]], 8, LOOK.lead, Math.PI / 8 + phase);
  lathe(m, x, z, [[0, tip - .45], [.2, tip - .3], [0, tip - .1]], 6, LOOK.gold);
  vane(m, x, tip - .1, z, 1, LOOK.gold, COCKEREL);
  return ZUIDERTOREN_TOP;
}
