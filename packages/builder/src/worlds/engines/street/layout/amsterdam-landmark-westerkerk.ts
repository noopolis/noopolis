// The Westerkerk by the Prinsengracht (Hendrick de Keyser, 1620 to 1631) and its Westertoren, drawn from their mapped
// parts. The church: a Dutch Renaissance hall in red brick banded with sandstone, low side walls with tall round-headed
// windows, and over them the nave and its two transepts, each ending north and south in a steep gable. The tower,
// 87 metres, the tallest church tower of Amsterdam: a brick shaft banded in stone, a square stone stage with its blue
// clock faces and corner obelisks, two octagonal lanterns of columns, the imperial crown of Maximilian in blue and
// gold, and the spire with its vane.
import { illuminated, type CitySolids, orientedBox, ringArea } from "../../../shared/layout/index.ts";
import {
  band, centreOf, clock, COCKEREL, colonnade, edgesOf, lathe, onEdge, opening, pilaster, polygon, portal, prism, vane, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle, type PartRoof } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { CROWN_BLUE, WESTERKERK_LOOK as LOOK } from "./skin-amsterdam-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;
// The tower to the vane's tip, and the church's side walls under the roofs.
export const WESTERTOREN_TOP = metres(87), SIDE_WALL = metres(15.5);

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Stone bands across the brick every metre and a half, the Renaissance way.
function banded(m: CitySolids, e: Edge, from: number, to: number): void {
  for (let y = Math.ceil((from + .2) / metres(1.6)) * metres(1.6); y < to - .2; y += metres(1.6)) band(m, e, y, .1, .04, LOOK.stone);
}

const roof = (piece: MapBuilding): PartRoof => piece.roof === "gabled"
  ? { kind: "ridge", rise: Math.max(1, piece.top - SIDE_WALL) } : { kind: "flat", rise: 0 };

const church: MassStyle = {
  roof, wall: () => LOOK.brick, roofColor: (piece) => piece.top < 3 ? LOOK.slate : piece.roof === "gabled" ? LOOK.slate : LOOK.lead,
  ridge: LOOK.trim,
  dress(m, e, from, to, piece, gable) {
    if (piece.top < 3) return;
    banded(m, e, from, to);
    band(m, e, to - .25, .25, .16, LOOK.stone);
    if (gable && e.length > 2) {
      // A transept or nave gable: a great round-headed window, a smaller one up in the gable and a finial on its peak.
      opening(m, e, { at: e.length / 2, y: from + metres(3), width: Math.min(e.length * .5, metres(5.5)), height: to - from - metres(4), head: "round",
        glass: illuminated(LOOK.glass, piece.index % 2 === 1), frame: LOOK.stone, mullions: 2, transoms: 2, tracery: true, arcSteps: 8 });
      if (from < .3) portal(m, e, e.length / 2, 0, metres(2.4), metres(2.6), LOOK.stone, LOOK.door, "square");
      opening(m, e, { at: e.length / 2, y: to + metres(2), width: metres(2), height: metres(3), head: "round", glass: LOOK.glass, frame: LOOK.stone });
      const [x, z] = onEdge(e, e.length / 2, .05), top = piece.top;
      lathe(m, x, z, [[.18, top - .1], [.18, top + .2], [0, top + 1]], 4, LOOK.stone, Math.PI / 4);
      for (const at of [.25, e.length - .25]) pilaster(m, e, at, from, to - from, .3, .12, LOOK.stone);
      return;
    }
    const bays = Math.max(1, Math.round(e.length / metres(7)));
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * e.length / bays, from, to - from, .3, .1, LOOK.stone);
    if (to - from < metres(8)) return;
    for (let i = 0; i < bays; i++)
      opening(m, e, { at: (i + .5) * e.length / bays, y: from + metres(2.6), width: Math.min(metres(3.6), e.length / bays * .5),
        height: to - from - metres(4.5), head: "round", glass: illuminated(LOOK.glass, (i + piece.index) % 3 === 0), frame: LOOK.stone,
        mullions: 1, transoms: 2, tracery: true });
  },
};

/** The church's masses. Returns its roof top. */
export function drawWesterkerk(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const pieces = piecesOf(map, b);
  drawMass(m, pieces, church);
  return Math.max(...pieces.map((p) => p.top));
}

/** The tower over its mapped shaft. Returns the vane's tip. */
export function drawWestertoren(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const pieces = piecesOf(map, b).sort((p, q) => p.base - q.base), shaft = pieces[0] ?? b, ring = shaft.rings[0] ?? [];
  const [x, z] = centreOf(ring), { u, lo, hi } = orientedBox(ring), side = Math.min(hi[0] - lo[0], hi[1] - lo[1]), phase = Math.atan2(u[1], u[0]);
  const top = shaft.top > 8 ? shaft.top : metres(40);
  // The brick shaft, banded, with stone corners and a balustrade.
  prism(m, ring, 0, top, LOOK.brick, LOOK.lead);
  for (const e of edgesOf(ring, .5)) {
    banded(m, e, 0, top);
    for (const at of [.15, e.length - .15]) pilaster(m, e, at, 0, top, .34, .08, LOOK.stone);
    opening(m, e, { at: e.length / 2, y: metres(4), width: metres(2.2), height: metres(5), head: "round", glass: LOOK.door, frame: LOOK.stone });
    for (const y of [metres(17), metres(28)]) opening(m, e, { at: e.length / 2, y, width: metres(1.8), height: metres(4.5), head: "round",
      glass: LOOK.glass, frame: LOOK.stone });
    band(m, e, top - .3, .3, .2, LOOK.stone);
  }
  // The square stone stage: corner columns, an arch each side, the blue clock faces over them, obelisks at the corners.
  const second = pieces[1], s2 = second ? Math.sqrt(ringArea(second.rings[0] ?? [])) : side * .8, y2 = top + metres(12);
  const square = polygon(x, z, s2 / Math.SQRT2, 4, phase + Math.PI / 4);
  prism(m, square, top, y2, LOOK.stone, LOOK.lead);
  for (const e of edgesOf(square)) {
    opening(m, e, { at: e.length / 2, y: top + metres(1), width: e.length * .42, height: metres(6.5), head: "round", glass: "#2b2a28", frame: LOOK.trim });
    for (const at of [.2, e.length - .2]) pilaster(m, e, at, top, y2 - top, .26, .2, LOOK.trim);
    const [cx, cz] = onEdge(e, e.length / 2);
    clock(m, cx, y2 - metres(3), cz, e.n, metres(2), LOOK.dial, LOOK.gold);
    band(m, e, y2 - .25, .25, .25, LOOK.trim);
  }
  for (const [cx, cz] of square) lathe(m, cx, cz, [[.2, y2], [.2, y2 + .3], [.1, y2 + .4], [0, y2 + 1.6]], 4, LOOK.stone, phase);
  // Two octagonal lanterns of columns, each on a balustrade and capped by a cornice.
  let y = y2;
  for (const [index, height, scale] of [[2, metres(12), .42], [3, metres(9), .3]] as const) {
    const part = pieces[index], r = part ? Math.sqrt(ringArea(part.rings[0] ?? []) / 2.83) : side * scale;
    lathe(m, x, z, [[r * 1.08, y], [r * 1.08, y + .35]], 8, LOOK.trim, Math.PI / 8);
    colonnade(m, x, z, r, 8, y + .35, height - .65, .2, LOOK.stone, Math.PI / 8);
    lathe(m, x, z, [[r * .6, y + .35], [r * .6, y + height - .3]], 8, "#3c3a36", Math.PI / 8);
    lathe(m, x, z, [[r * 1.1, y + height - .3], [r * 1.12, y + height], [r * .9, y + height + .15]], 8, LOOK.trim, Math.PI / 8);
    y += height + .15;
  }
  // The imperial crown: a blue band rimmed in gold, four arches meeting over a blue cap, the orb and cross.
  const rc = side * .2;
  lathe(m, x, z, [[rc * .9, y], [rc * 1.05, y + .12], [rc * 1.05, y + .55], [rc * 1.12, y + .68]], 12, CROWN_BLUE);
  lathe(m, x, z, [[rc * 1.1, y + .1], [rc * 1.1, y + .2]], 12, LOOK.gold);
  lathe(m, x, z, [[rc * 1.14, y + .6], [rc * 1.14, y + .72]], 12, LOOK.gold);
  lathe(m, x, z, [[rc, y + .7], [rc * .85, y + 1.2], [rc * .45, y + 1.55], [0, y + 1.65]], 12, CROWN_BLUE);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 4 + phase;
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6 * Math.PI, t1 = (i + 1) / 6 * Math.PI, p = (t: number, lift: number): [number, number, number] =>
        [x + Math.cos(a) * rc * 1.12 * Math.cos(t), y + .7 + Math.sin(t) * (1.05 + lift), z + Math.sin(a) * rc * 1.12 * Math.cos(t)];
      const [ax, ay, az] = p(t0, 0), [bx, by, bz] = p(t1, 0), [cx, cy, cz] = p(t1, .12), [dx, dy, dz] = p(t0, .12);
      m.face([[ax, ay, az], [bx, by, bz], [cx, cy, cz], [dx, dy, dz]], LOOK.gold, 1.05);
    }
  }
  y += 1.8;
  lathe(m, x, z, [[0, y - .05], [.2, y + .1], [.2, y + .2], [0, y + .38]], 8, LOOK.gold);
  // The spire over the crown and the vane.
  const tip = WESTERTOREN_TOP - 1;
  lathe(m, x, z, [[.14, y + .38], [.1, y + .7], [.02, tip]], 8, LOOK.lead);
  vane(m, x, tip, z, 1, LOOK.gold, COCKEREL);
  return WESTERTOREN_TOP;
}
