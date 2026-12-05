// The Paleis op de Dam, Jacob van Campen's town hall of 1648 to 1665, drawn from its mapped parts: a sandstone block
// round two courtyards under hipped slate roofs, corner pavilions under pyramids, regular rows of windows (ground
// floor, mezzanine, the tall windows of the main floor, the upper floor, attic lights) between two orders of
// pilasters, a cornice at 24 metres, the projecting middle bays front and back with their sculpted pediments and
// statues, the seven small arched entrances under the front pediment, and the cupola: a drum of arches and
// columns, the copper dome, its lantern and the gilded cog ship 51 metres over the Dam.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, centreOf, COG, colonnade, edgesOf, lathe, onEdge, opening, pilaster, polygon, prism, vane, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle, type PartRoof } from "./amsterdam-landmark-mass.ts";
import type { AmsterdamMap, MapBuilding } from "./amsterdam-map-data.ts";
import { AMSTERDAM_UNIT } from "./amsterdam-map-format.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { PALEIS_LOOK as LOOK } from "./skin-amsterdam-landmarks.ts";

const metres = (m: number): number => m / AMSTERDAM_UNIT;
// The cornice, the cupola's top under the ship, and the storeys of windows: sill and head over the ground.
export const PALEIS_CORNICE = metres(24.5), PALEIS_TOP = metres(51);
const BAY = metres(3.3);
const ROWS: readonly [sill: number, head: number, kind: "tall" | "low"][] = [
  [metres(1.6), metres(5.4), "tall"], [metres(6.6), metres(8.2), "low"], [metres(9.8), metres(14.6), "tall"], [metres(16.2), metres(20.4), "tall"],
  [metres(21.6), metres(23.2), "low"],
];

/** The palace's parts: its masses on the ground, and the cupola standing on the roof. */
export function paleisParts(map: AmsterdamMap, b: MapBuilding): { ground: MapBuilding[]; cupola?: MapBuilding } {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const cupola = pieces.find((p) => p.base > 1);
  return { ground: pieces.filter((p) => p !== cupola), ...(cupola && { cupola }) };
}

const roof = (piece: MapBuilding): PartRoof => {
  if (piece.roof === "skillion" || piece.top < PALEIS_CORNICE) return { kind: "flat", rise: 0 };
  return { kind: piece.roof === "pyramidal" ? "pyramid" : "hip", rise: Math.max(.3, piece.top - PALEIS_CORNICE) };
};

// A projecting middle bay: a gabled part a third as long as a wing.
const middleBay = (piece: MapBuilding): boolean => {
  const { lo, hi } = orientedBox(piece.rings[0] ?? []);
  return piece.roof === "gabled" && hi[0] - lo[0] < 13 && hi[0] - lo[0] > 8;
};

function facade(m: CitySolids, e: Edge, from: number, to: number, seed: number): void {
  const bays = Math.max(1, Math.round(e.length / BAY)), step = e.length / bays;
  band(m, e, 0, metres(1.2), .12, LOOK.trim);
  if (to > PALEIS_CORNICE - .5) band(m, e, to - .3, .3, .32, LOOK.trim);
  if (to > metres(13)) band(m, e, metres(9.2), .14, .1, LOOK.trim);
  for (let i = 0; i <= bays; i++) {
    pilaster(m, e, i * step, metres(1.2), Math.min(to, metres(9)) - metres(1.2), .26, .07, LOOK.trim);
    if (to > metres(15)) pilaster(m, e, i * step, metres(9.4), to - metres(9.4) - .3, .24, .07, LOOK.trim);
  }
  for (let i = 0; i < bays; i++) ROWS.forEach(([sill, head, kind], row) => {
    if (sill < from + .1 || head > to - .35) return;
    opening(m, e, { at: (i + .5) * step, y: sill, width: Math.min(step * (kind === "tall" ? .45 : .4), .75), height: head - sill, head: "square",
      glass: illuminated(LOOK.glass, (i * 7 + row * 3 + seed) % 5 === 0), frame: "#efe6d0", mullions: kind === "tall" ? 1 : 0,
      transoms: kind === "tall" ? 2 : 0 });
  });
}

/** The palace: its wings and pavilions, the front and back bays, then the cupola. Returns the ship's top. */
export function drawPaleis(m: CitySolids, map: AmsterdamMap, b: MapBuilding): number {
  const { ground, cupola } = paleisParts(map, b), centre = b.centre;
  const style: MassStyle = {
    roof, wall: () => LOOK.stone, roofColor: (piece) => piece.roof === "pyramidal" ? LOOK.lead : LOOK.slate,
    dress: (mm, e, from, to, piece) => facade(mm, e, from, to, piece.index),
  };
  drawMass(m, ground, style);
  for (const bay of ground.filter(middleBay)) frontispiece(m, bay, centre);
  if (cupola) drawCupola(m, cupola);
  return PALEIS_TOP + .6;
}

// The outward face of a middle bay: its pediment over the cornice, statues on it and, at the front on the Dam, the
// seven arches of the entrance.
function frontispiece(m: CitySolids, bay: MapBuilding, centre: Point2): void {
  const out = edgesOf(bay.rings[0] ?? [], .5).filter((e) => {
    const mid = onEdge(e, e.length / 2);
    return (mid[0] - centre[0]) * e.n[0] + (mid[1] - centre[1]) * e.n[1] > 0;
  }).sort((p, q) => q.length - p.length)[0];
  if (!out) return;
  const y = PALEIS_CORNICE, rise = metres(6.5), half = out.length / 2 - .1;
  const at = (s: number, h: number, o: number): Point3 => { const [x, z] = onEdge(out, out.length / 2 + s, o); return [x, y + h, z]; };
  m.face([at(-half, 0, .02), at(half, 0, .02), at(0, rise, .02)], LOOK.stone, .95);
  m.face([at(-half, 0, -.02), at(0, rise, -.02), at(half, 0, -.02)], LOOK.stone, .8);
  // The cornices round the pediment, and its tympanum filled with figures.
  for (const side of [-1, 1]) m.face([at(side * (half + .2), -.05, .25), at(0, rise + .15, .25), at(0, rise - .12, .25), at(side * (half - .1), .1, .25)],
    LOOK.trim, .9);
  m.face([at(-half + .6, .25, .1), at(half - .6, .25, .1), at(0, rise - .55, .1)], "#b9aa88", .9);
  for (let k = -4; k <= 4; k++) {
    const h = (rise - .8) * (1 - Math.abs(k) / 5) * .8;
    if (h > .2) { const [x, , z] = at(k * half / 5.2, 0, .18); m.box(x, y + .3, z, .32, h, .12, "#d8ccb0", Math.atan2(out.u[1], out.u[0])); }
  }
  for (const [s, h] of [[0, rise + .1], [-half, .1], [half, .1]] as const) {
    const [x, sy, z] = at(s, h, -.1);
    lathe(m, x, z, [[.22, sy], [.22, sy + .25], [.16, sy + .3], [.13, sy + 1.1], [.07, sy + 1.35], [0, sy + 1.45]], 6, "#cbbd99");
  }
  // On the Dam side, the seven arches the seven provinces enter by.
  if (out.n[0] > .5) for (let k = 0; k < 7; k++)
    opening(m, out, { at: out.length / 2 + (k - 3) * metres(3.1), y: metres(.2), width: metres(2), height: metres(5), head: "round",
      glass: "#2a2622", frame: LOOK.trim });
}

// The cupola: a square plinth, an octagonal drum of arched openings with paired columns at its corners, the copper
// dome, an open lantern and the ship.
function drawCupola(m: CitySolids, part: MapBuilding): void {
  const [x, z] = centreOf(part.rings[0] ?? []), r = Math.sqrt(ringArea(part.rings[0] ?? []) / 2.83), base = PALEIS_CORNICE + metres(2);
  const drum = base + metres(1.2), eave = drum + metres(8.5), dome = eave + metres(6.5), lantern = dome + metres(3);
  // The ship's mast tops the palace at 51 metres.
  const top = PALEIS_TOP - metres(2.4) - .9;
  prism(m, polygon(x, z, r * 1.25, 4, Math.PI / 4), base - metres(2), drum, LOOK.stone, LOOK.lead);
  const octagon = polygon(x, z, r, 8, Math.PI / 8);
  walls(m, octagon, drum, eave, LOOK.stone);
  for (const e of edgesOf(octagon)) {
    opening(m, e, { at: e.length / 2, y: drum + metres(1.2), width: e.length * .48, height: metres(5.6), head: "round",
      glass: illuminated(LOOK.glass, false), frame: LOOK.trim });
    band(m, e, eave - .25, .25, .2, LOOK.trim);
  }
  colonnade(m, x, z, r * 1.04, 16, drum, eave - drum - .25, .14, LOOK.trim, Math.PI / 8 - .09);
  lathe(m, x, z, [[r * 1.02, eave], [r * .98, eave + (dome - eave) * .35], [r * .78, eave + (dome - eave) * .7], [r * .42, dome - .15],
    [r * .3, dome]], 8, LOOK.copper, Math.PI / 8);
  colonnade(m, x, z, r * .32, 8, dome, lantern - dome - .3, .08, LOOK.copper, Math.PI / 8);
  lathe(m, x, z, [[r * .36, lantern - .3], [r * .36, lantern], [r * .18, lantern + (top - lantern) * .6], [.03, top]], 8, LOOK.copper, Math.PI / 8);
  lathe(m, x, z, [[0, top - .1], [.16, top], [0, top + .14]], 6, LOOK.gold);
  vane(m, x, top + .1, z, metres(2.4), LOOK.gold, COG);
}
