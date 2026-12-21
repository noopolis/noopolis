// St. Marienkirche (begun about 1270), Berlin's oldest parish church still in use, drawn from its mapped parts: a
// Gothic hall of red brick on a base of grey granite fieldstone under one steep tiled roof, stepped buttresses between
// tall traceried windows, the polygonal east choir, low chapels and a porch along the north side. Its west tower: a
// square shaft of fieldstone and brick with blind arcades, and Carl Gotthard Langhans' copper-green top of 1790, a
// square stage with corner pinnacles, an open octagonal lantern and the slender spire, 90 metres to the cross.
import { illuminated, orientedBox, ringArea, type CitySolids } from "../../../shared/layout/index.ts";
import {
  band, buttress, centreOf, edgesOf, lathe, onEdge, opening, pilaster, polygon, portal, prism, pyramid, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { MARIENKIRCHE_LOOK as LOOK } from "./skin-berlin-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;
export const MARIENKIRCHE_TOP = metres(90);
export const MARIENKIRCHE_EAVE = metres(19);
const EAVE = MARIENKIRCHE_EAVE, RIDGE = metres(35), FIELDSTONE = metres(4.5), SHAFT = metres(50), STAGE = metres(62);

export interface MarienkircheParts { hall: MapBuilding; choir?: MapBuilding; chapels: MapBuilding[]; tower?: MapBuilding }

/** The church's parts: the hall (the largest), its east choir, the low chapels and porch, the west tower's shaft. */
export function marienkircheParts(map: CityMap, b: MapBuilding): MarienkircheParts {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const area = (p: MapBuilding): number => ringArea(p.rings[0] ?? []);
  const tower = pieces.filter((p) => p.top > metres(40) && area(p) > 12).sort((p, q) => area(q) - area(p))[0];
  const rest = pieces.filter((p) => p !== tower && p.top <= metres(40)).sort((p, q) => area(q) - area(p));
  const hall = rest[0] ?? b;
  const choir = rest.find((p) => p !== hall && p.top >= metres(18) && area(p) > 10);
  const chapels = rest.filter((p) => p !== hall && p !== choir && p.top > metres(8) && p.top < metres(18) && area(p) > 4);
  return { hall, chapels, ...(choir && { choir }), ...(tower && { tower }) };
}

// A stretch of wall a hair proud of the brick, from y0 to y1: the granite fieldstone of the oldest courses.
function fieldstone(m: CitySolids, e: Edge, y0: number, y1: number): void {
  const [ax, az] = onEdge(e, 0, .03), [bx, bz] = onEdge(e, e.length, .03);
  m.face([[ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az]], LOOK.fieldstone, .9);
}

// Granite below, brick above, a stone string course at the sill and the eave.
function base(m: CitySolids, e: Edge, from: number, to: number): void {
  const stone = Math.min(to, from + FIELDSTONE);
  if (stone > from + .1) fieldstone(m, e, from, stone);
  band(m, e, stone - .06, .12, .1, LOOK.stone);
  band(m, e, to - .2, .2, .16, LOOK.stone);
}

function hallStyle(): MassStyle {
  return {
    roof: (piece) => piece.top > metres(20) ? { kind: "ridge", rise: Math.max(0, Math.min(RIDGE, piece.top) - EAVE) } : { kind: "flat", rise: 0 },
    wall: () => LOOK.brick, roofColor: () => LOOK.slate, ridge: LOOK.trim,
    dress(m, e, from, to, piece, gable) {
      base(m, e, from, to);
      if (gable) return gableEnd(m, e, from, to);
      const bays = Math.max(1, Math.round(e.length / metres(7.5))), bay = e.length / bays;
      for (let i = 0; i <= bays; i++) buttress(m, e, Math.min(e.length - .2, Math.max(.2, i * bay)), from, to - .3, LOOK.brick, LOOK.stone, .3);
      for (let i = 0; i < bays; i++) {
        if (bay < metres(3)) continue;
        opening(m, e, { at: (i + .5) * bay, y: from + FIELDSTONE + metres(1), width: Math.min(metres(3.2), bay * .5),
          height: Math.max(metres(4), to - from - FIELDSTONE - metres(2.5)), head: "pointed", glass: illuminated(LOOK.glass, (i + piece.index) % 4 === 1),
          frame: LOOK.stone, mullions: 2, transoms: 1, tracery: true });
      }
    },
  };
}

// The east gable over the choir, or a plain gable end: a great window rising into the gable, blind niches either side.
function gableEnd(m: CitySolids, e: Edge, from: number, to: number): void {
  if (e.length < metres(4)) return;
  opening(m, e, { at: e.length / 2, y: from + FIELDSTONE + metres(1.5), width: Math.min(e.length * .35, metres(5)), height: to - from - FIELDSTONE,
    head: "pointed", glass: LOOK.glass, frame: LOOK.stone, mullions: 3, transoms: 2, tracery: true, arcSteps: 8 });
  for (const s of [-1, 1]) opening(m, e, { at: e.length / 2 + s * e.length * .3, y: to, width: metres(1.2), height: metres(4), head: "pointed",
    glass: LOOK.niche, frame: LOOK.brick });
}

// The low north chapels and the porch: brick under a stone coping, a pointed window or door to the street.
function chapelStyle(): MassStyle {
  return {
    roof: () => ({ kind: "flat", rise: 0 }), wall: () => LOOK.brick, roofColor: () => LOOK.slate,
    dress(m, e, from, to, piece) {
      base(m, e, from, to);
      if (e.length < metres(2.5)) return;
      if (piece.index % 3 === 0) portal(m, e, e.length / 2, from, metres(1.8), metres(3.4), LOOK.stone, LOOK.door, "pointed");
      else opening(m, e, { at: e.length / 2, y: from + metres(2.5), width: Math.min(metres(1.8), e.length * .5), height: to - from - metres(4),
        head: "pointed", glass: LOOK.glass, frame: LOOK.stone, mullions: 1, tracery: true });
    },
  };
}

/** The church and its tower. Returns the cross's tip. */
export function drawMarienkirche(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { hall, choir, chapels, tower } = marienkircheParts(map, b);
  drawMass(m, [hall, ...choir ? [choir] : []], hallStyle());
  if (choir) choirRoof(m, choir);
  if (chapels.length) drawMass(m, chapels, chapelStyle());
  return tower ? drawTower(m, tower) : RIDGE;
}

// The choir's polygonal end under a hipped cap rising to the hall's ridge.
function choirRoof(m: CitySolids, choir: MapBuilding): void {
  pyramid(m, choir.rings[0] ?? [], Math.min(choir.top, EAVE), Math.min(choir.top, EAVE) + metres(9), LOOK.slate);
}

function drawTower(m: CitySolids, shaft: MapBuilding): number {
  const ring = shaft.rings[0] ?? [], [x, z] = centreOf(ring), { u, lo, hi } = orientedBox(ring), side = Math.min(hi[0] - lo[0], hi[1] - lo[1]);
  const phase = Math.atan2(u[1], u[0]);
  // The square shaft: fieldstone to the hall's eave, brick above with tiers of blind pointed arcades and a belfry.
  prism(m, ring, 0, SHAFT, LOOK.brick, LOOK.copper);
  for (const e of edgesOf(ring, .5)) {
    fieldstone(m, e, 0, EAVE);
    band(m, e, EAVE, .2, .14, LOOK.stone);
    for (const at of [.2, e.length - .2]) pilaster(m, e, at, EAVE, SHAFT - EAVE, .4, .12, LOOK.brick);
    const arches = Math.max(2, Math.round(e.length / metres(2.6)));
    for (const [y, h] of [[EAVE + metres(3), metres(7)], [EAVE + metres(13), metres(7)]] as const) {
      for (let i = 0; i < arches; i++) opening(m, e, { at: (i + .5) * e.length / arches, y, width: e.length / arches * .55, height: h,
        head: "pointed", glass: LOOK.niche, frame: LOOK.brick });
      band(m, e, y + h + metres(.8), .12, .1, LOOK.stone);
    }
    opening(m, e, { at: e.length / 2, y: SHAFT - metres(7), width: metres(2.2), height: metres(5), head: "pointed", glass: "#26221f", frame: LOOK.stone, mullions: 1 });
    band(m, e, SHAFT - .3, .3, .2, LOOK.stone);
  }
  // Langhans' top in green copper: a square stage with louvred pointed openings and corner pinnacles.
  const r1 = side * .4, stage = polygon(x, z, r1 * Math.SQRT2, 4, phase + Math.PI / 4);
  prism(m, stage, SHAFT, STAGE, LOOK.copper, LOOK.copper);
  for (const e of edgesOf(stage)) {
    opening(m, e, { at: e.length / 2, y: SHAFT + metres(2), width: e.length * .4, height: STAGE - SHAFT - metres(4), head: "pointed", glass: "#22302b",
      frame: LOOK.trim, mullions: 1 });
    // A small gable over each face.
    const [cx, cz] = onEdge(e, e.length / 2, .05);
    lathe(m, cx, cz, [[e.length * .28, STAGE - .05], [0, STAGE + metres(3.5)]], 4, LOOK.copper, phase + Math.PI / 4);
  }
  for (const [px, pz] of polygon(x, z, side * .58, 4, phase + Math.PI / 4))
    lathe(m, px, pz, [[.22, SHAFT], [.22, SHAFT + metres(5)], [.3, SHAFT + metres(5.4)], [0, SHAFT + metres(10)]], 4, LOOK.copper, phase);
  // The open octagonal lantern on slim posts, a second smaller one, then the needle spire, the orb and the cross.
  const r2 = r1 * .78, y3 = STAGE + metres(7), y4 = y3 + metres(6);
  lathe(m, x, z, [[r2 * 1.05, STAGE], [r2 * 1.05, STAGE + .25]], 8, LOOK.copper, Math.PI / 8 + phase);
  for (const [px, pz] of polygon(x, z, r2, 8, Math.PI / 8 + phase)) m.box(px, STAGE + .25, pz, .14, y3 - STAGE - .5, .14, LOOK.copper);
  lathe(m, x, z, [[r2 * .55, STAGE + .25], [r2 * .55, y3 - .25]], 8, "#24302c", Math.PI / 8 + phase);
  lathe(m, x, z, [[r2 * 1.1, y3 - .25], [r2 * 1.1, y3], [r2 * .7, y3 + .6], [r2 * .7, y4 - .3], [r2 * .85, y4]], 8, LOOK.copper, Math.PI / 8 + phase);
  const tip = MARIENKIRCHE_TOP - metres(2.5);
  lathe(m, x, z, [[r2 * .85, y4], [r2 * .4, y4 + metres(2)], [r2 * .3, y4 + metres(4)], [.05, tip]], 8, LOOK.copper, Math.PI / 8 + phase);
  lathe(m, x, z, [[0, tip - .1], [.22, tip + .1], [0, tip + .35]], 6, LOOK.gold);
  m.box(x, tip + .3, z, .05, metres(2.2), .05, LOOK.gold);
  m.box(x, tip + .3 + metres(1.4), z, metres(1.2), .05, .05, LOOK.gold, phase);
  return MARIENKIRCHE_TOP;
}
