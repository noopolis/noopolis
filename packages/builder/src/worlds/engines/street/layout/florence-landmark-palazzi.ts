// Three Florentine civic and Medici palazzi: Palazzo Vecchio with its 94.5 m Torre di Arnolfo,
// Vasari's Mannerist Galleria degli Uffizi framing Piazzale degli Uffizi, and the cyclopean rusticated
// Palazzo Pitti stepping down from its 35 m Brunelleschi core to 23 m lateral and rondo wings.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { clipRing, keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, cap, centreOf, clock, edgesOf, facing, hipRoof, lathe, onEdge, opening, pilaster, polygon, prism, pyramid,
  ridgeRoof, vane, walls, type Edge, type Silhouette,
} from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { PALAZZO_PITTI_LOOK, PALAZZO_VECCHIO_LOOK, UFFIZI_LOOK } from "./skin-florence-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const PALAZZO_VECCHIO_TOP = 96 / CITY_UNIT;
export const UFFIZI_TOP = 26 / CITY_UNIT;
export const PALAZZO_PITTI_TOP = 38 / CITY_UNIT;

// Florentine lion/giglio vane silhouette atop the Torre di Arnolfo.
const GIGLIO_VANE: Silhouette = [
  [[-.28, 0], [.28, 0], [.22, .18], [-.22, .18]],
  [[-.08, .18], [.08, .18], [.05, .52], [-.05, .52]],
  [[-.26, .16], [-.1, .22], [-.28, .42]],
  [[.26, .16], [.1, .22], [.28, .42]],
];

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Clips a world ring to an oriented (s, t) rectangle along axes (u, v).
function clipLocal(ring: readonly Point2[], u: Point2, v: Point2, rect: [number, number, number, number]): Point2[] {
  const local = ring.map(([x, z]): Point2 => [x * u[0] + z * u[1], x * v[0] + z * v[1]]);
  return clipRing(local, rect).map(([s, t]): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t]);
}

// Rusticated stone bands and rhythmic courtyard walls facing inward around inner holes.
function courtyardWalls(
  m: CitySolids,
  holes: readonly (readonly Point2[])[],
  y0: number,
  y1: number,
  wall: Material,
  trim: Material,
  glass: Material,
): void {
  for (const hole of holes) {
    for (const e of edgesOf(hole, .5)) {
      const inward: Point2 = [-e.n[0], -e.n[1]];
      const flipped: Edge = { a: e.b, b: e.a, length: e.length, u: [-e.u[0], -e.u[1]], n: inward };
      m.face([[flipped.a[0], y0, flipped.a[1]], [flipped.b[0], y0, flipped.b[1]], [flipped.b[0], y1, flipped.b[1]],
        [flipped.a[0], y1, flipped.a[1]]], wall, facing(inward));
      for (const y of [y0 + metres(5.5), y1 - metres(1)]) band(m, flipped, y, .14, .08, trim);
      const bays = Math.max(1, Math.round(flipped.length / metres(4.2)));
      for (let i = 0; i < bays; i++) {
        const at = (i + .5) * flipped.length / bays, w = Math.min(metres(1.8), flipped.length / bays * .52);
        opening(m, flipped, { at, y: y0 + .15, width: w, height: metres(4.2), head: "round", glass: "#24211d", frame: trim });
        if (y1 - y0 > metres(12)) {
          opening(m, flipped, { at, y: y0 + metres(7.8), width: w * .72, height: metres(2.8), head: "round", glass, frame: trim, mullions: 1 });
        }
      }
    }
  }
}

// Battlements along a ring's edges: square Guelph merlons or swallowtail Ghibelline merlons.
function crenellations(
  m: CitySolids,
  ring: readonly Point2[],
  y: number,
  h: number,
  step: number,
  depth: number,
  color: Material,
  swallowtail: boolean,
): void {
  for (const e of edgesOf(ring, .6)) {
    const count = Math.max(2, Math.round(e.length / step)), w = e.length / count * .54;
    const yaw = Math.atan2(e.u[1], e.u[0]);
    for (let i = 0; i < count; i++) {
      const [x, z] = onEdge(e, (i + .5) * e.length / count, -depth / 2 + .06);
      m.box(x, y, z, w, h, depth, color, yaw);
      if (!swallowtail) continue;
      for (const side of [-1, 1]) {
        const [hx, hz] = onEdge(e, (i + .5) * e.length / count + side * w * .31, -depth / 2 + .06);
        m.box(hx, y + h, hz, w * .34, h * .45, depth, color, yaw);
      }
    }
  }
}

// Dress a rusticated Palazzo Vecchio wall with horizontal ashlar courses, stringcourses, and Gothic bifore.
function dressVecchioEdge(m: CitySolids, e: Edge, from: number, to: number, seed: number, arches: boolean): void {
  const L = PALAZZO_VECCHIO_LOOK;
  for (let y = Math.ceil((from + .5) / metres(2.2)) * metres(2.2); y < to - metres(1.8); y += metres(2.2)) {
    band(m, e, y, .07, .04, L.stoneDark);
  }
  for (const y of [metres(8.5), metres(17.5), metres(27)]) {
    if (y > from + 1 && y < to - 1) band(m, e, y, .16, .1, L.trim);
  }
  if (e.length < metres(3.6)) return;
  const bays = Math.max(1, Math.round(e.length / metres(4.8)));
  for (let i = 0; i < bays; i++) {
    const at = (i + .5) * e.length / bays, w = Math.min(metres(1.8), e.length / bays * .46);
    if (arches && from < 1 && i % 2 === 0) {
      opening(m, e, { at, y: .15, width: Math.min(metres(2.1), w * 1.15), height: metres(4.4), head: "round", glass: "#24211d", frame: L.stoneDark });
    }
    for (const [row, wy] of [metres(10.5), metres(20)].entries()) {
      if (wy < from + .4 || wy + metres(3.2) > to - metres(1.8)) continue;
      opening(m, e, { at, y: wy, width: w, height: metres(3.1), head: "pointed",
        glass: illuminated(L.glass, (i + row + seed) % 4 === 0), frame: L.trim, mullions: 1, transoms: 1 });
    }
  }
}

/** Draws Palazzo Vecchio: 34 m rusticated civic block with Guelph ballatoio, 24 m rear Vasari wings, and 94.5 m Torre di Arnolfo. */
export function drawPalazzoVecchio(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = PALAZZO_VECCHIO_LOOK, parts = piecesOf(map, b);
  const towerPart = [...parts].sort((a, c) => c.top - a.top)[0];
  const frontPart = parts.find((p) => p !== towerPart && ringAreaApprox(p) > 80 && p.centre[0] < b.centre[0]);
  const rearEave = metres(23.5), frontEave = metres(34), corbelY = metres(31.6), parapetY = metres(33.3);
  const outer = b.rings[0] ?? [];

  // Base footprint and 4 inner courtyards up to the 23.5 m rear wing eave.
  walls(m, outer, 0, rearEave, L.stone);
  for (const e of edgesOf(outer, .4)) dressVecchioEdge(m, e, 0, rearEave, b.index, true);
  courtyardWalls(m, b.rings.slice(1), 0, rearEave, L.stoneDark, L.trim, illuminated(L.glass, false));
  cap(m, keyhole(b.rings), rearEave, L.roof, .9);

  // Terracotta pitched roofs over the rear Vasari wings behind the front block.
  const frontCut = (frontPart?.box[1] ?? b.box[0] + 15) - .6;
  const rearWing = clipRing(outer, [frontCut, b.box[1] + 1, b.box[2] - 1, b.box[3] + 1]);
  if (rearWing.length >= 3) ridgeRoof(m, rearWing, rearEave, metres(2.8), L.roof, L.stone);

  // Original 1299 civic front block rising to 34 m with corbelled ballatoio and square Guelph battlements.
  const frontRing = frontPart?.rings[0] ?? clipRing(outer, [b.box[0] - 1, frontCut + 1, b.box[2] - 1, b.box[3] + 1]);
  if (frontRing.length >= 3) {
    walls(m, frontRing, rearEave - .2, corbelY, L.stone);
    for (const e of edgesOf(frontRing, .4)) {
      dressVecchioEdge(m, e, rearEave, corbelY, b.index + 3, false);
      const corbels = Math.max(2, Math.round(e.length / metres(1.3)));
      for (let i = 0; i < corbels; i++) pilaster(m, e, (i + .5) * e.length / corbels, corbelY - metres(.9), metres(.95), .22, .36, L.stoneDark);
      band(m, e, corbelY, parapetY - corbelY, .38, L.stone);
    }
    cap(m, frontRing, parapetY, L.roof, .92);
    crenellations(m, frontRing, parapetY, metres(1.4), metres(1.9), .26, L.stone, false);
  }

  // Torre di Arnolfo: rusticated shaft, west-facing clock dial, Ghibelline gallery, open belfry, pyramid and vane.
  const tRing = towerPart && towerPart.top > 18 ? (towerPart.rings[0] ?? []) : polygon(b.box[0] + 2.8, b.centre[1], 2.1, 4, Math.PI / 4);
  const [tx, tz] = centreOf(tRing), shaftTop = metres(74), galleryTop = metres(77.4), belfryTop = metres(89.5), apex = metres(92.8);
  prism(m, tRing, frontEave - 1, shaftTop, L.stone, L.stoneDark);
  const westEdge = edgesOf(tRing, .4).sort((a, c) => a.n[0] - c.n[0])[0];
  for (const e of edgesOf(tRing, .4)) {
    for (let y = frontEave + metres(2); y < shaftTop - 1; y += metres(2.4)) band(m, e, y, .07, .04, L.stoneDark);
    opening(m, e, { at: e.length / 2, y: metres(46), width: .38, height: metres(2.8), head: "pointed", glass: "#1e1c1a", frame: L.trim });
    const corbels = Math.max(2, Math.round(e.length / metres(1.1)));
    for (let i = 0; i < corbels; i++) pilaster(m, e, (i + .5) * e.length / corbels, shaftTop - metres(.9), metres(1), .2, .4, L.stoneDark);
  }
  if (westEdge) {
    const [cx, cz] = onEdge(westEdge, westEdge.length / 2, .06);
    clock(m, cx, metres(57), cz, westEdge.n, Math.min(westEdge.length * .36, metres(2.2)), illuminated(L.dial), L.shutter);
  }
  const galleryRing = tRing.map(([px, pz]): Point2 => [tx + (px - tx) * 1.24, tz + (pz - tz) * 1.24]);
  prism(m, galleryRing, shaftTop, galleryTop, L.stone, L.stoneDark);
  crenellations(m, galleryRing, galleryTop, metres(1.5), metres(1.5), .24, L.stone, true);

  // Open 4-pillar stone belfry chamber with bronze bell, pyramidal cap, and golden giglio vane.
  const belfryRing = tRing.map(([px, pz]): Point2 => [tx + (px - tx) * .8, tz + (pz - tz) * .8]);
  for (const [px, pz] of belfryRing) m.box(px, galleryTop, pz, .42, belfryTop - galleryTop, .42, L.stone);
  lathe(m, tx, tz, [[.55, galleryTop + metres(2)], [.48, galleryTop + metres(3.6)], [.2, galleryTop + metres(4.4)], [0, galleryTop + metres(4.8)]], 8, L.gold);
  prism(m, belfryRing, belfryTop - metres(1.1), belfryTop, L.stone, L.trim);
  pyramid(m, belfryRing, belfryTop, apex, L.stoneDark, [tx, tz]);
  vane(m, tx, apex, tz, metres(1.7), L.gold, GIGLIO_VANE);
  return PALAZZO_VECCHIO_TOP;
}

const ringAreaApprox = (b: MapBuilding): number => {
  const [l, r, n, f] = b.box;
  return (r - l) * (f - n);
};

/** Draws the Galleria degli Uffizi: pietra serena Doric loggia, Mannerist bays, glazed top gallery, and Arno Serlian arch. */
export function drawUffizi(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = UFFIZI_LOOK, outer = b.rings[0] ?? [], eave = metres(23.5);
  const { u, v, lo, hi } = orientedBox(outer);
  walls(m, outer, 0, eave, L.vault);

  for (const e of edgesOf(outer, .4)) {
    const mid = onEdge(e, e.length / 2);
    const serlian = e.n[1] > .72 && mid[1] > b.box[3] - 6 && e.length > 4;
    band(m, e, 0, metres(.7), .08, L.trim);
    for (const y of [metres(5.9), metres(9.5), metres(16.6), eave - metres(.45)]) band(m, e, y, .18, .12, L.trim);
    band(m, e, eave - .1, .16, .34, L.roof);

    if (serlianEdge(e, serlian)) {
      const span = e.length * .82, sideW = span * .22, midW = span * .36;
      opening(m, e, { at: e.length / 2, y: .1, width: midW, height: metres(9.2), head: "round", glass: "#1b1d20", frame: L.trim });
      for (const side of [-1, 1]) {
        opening(m, e, { at: e.length / 2 + side * (midW / 2 + sideW / 2 + .25), y: .1, width: sideW, height: metres(6.8), head: "round",
          glass: "#1b1d20", frame: L.trim });
        pilaster(m, e, e.length / 2 + side * (midW / 2 + .12), 0, metres(9.5), .28, .14, L.trim);
      }
    }

    if (e.length < metres(4.5)) continue;
    const bays = Math.max(1, Math.round(e.length / metres(4)));
    for (let i = 0; i <= bays; i++) {
      if (!serlianEdge(e, serlian)) pilaster(m, e, i * e.length / bays, 0, metres(6), .32, .12, L.trim);
      pilaster(m, e, i * e.length / bays, metres(17), metres(5.2), .16, .08, L.trim);
    }
    for (let i = 0; i < bays; i++) {
      const at = (i + .5) * e.length / bays, step = e.length / bays;
      if (!serlianEdge(e, serlian)) {
        opening(m, e, { at, y: .1, width: step * .62, height: metres(5.2), head: "round", glass: "#1c1f22", frame: L.trim });
      }
      opening(m, e, { at, y: metres(6.8), width: Math.min(step * .45, .72), height: metres(1.8), head: "square", glass: L.glass, frame: L.trim });
      const wW = Math.min(step * .48, .82);
      opening(m, e, { at, y: metres(10.5), width: wW, height: metres(4.2), head: "square",
        glass: illuminated(L.glass, (i + b.index) % 4 === 0), frame: L.trim, mullions: 1, transoms: 1 });
      // Alternating Mannerist triangular / flat pediment cap above piano nobile windows.
      const [px, pz] = onEdge(e, at, .08), yaw = Math.atan2(e.u[1], e.u[0]);
      m.box(px, metres(15), pz, wW + .28, i % 2 === 0 ? .18 : .12, .12, L.trim, yaw);
      opening(m, e, { at, y: metres(17.1), width: step * .78, height: metres(4.5), head: "square",
        glass: illuminated(L.glass, true), frame: L.trim, mullions: 1 });
    }
  }

  cap(m, outer, eave, L.roof, .9);
  // Hipped terracotta roofs over the West wing, East wing, and South Arno bridge wing.
  const wingRects: [number, number, number, number][] = [
    [lo[0] - 1, hi[0] + 1, 2, hi[1] + 1],
    [lo[0] - 1, hi[0] + 1, lo[1] - 1, -11.9],
    [80.4, hi[0] + 1, -13.5, 9.5],
  ];
  for (const rect of wingRects) {
    const wing = clipLocal(outer, u, v, rect);
    if (wing.length >= 3) hipRoof(m, wing, eave, metres(2.1), L.roof);
  }
  // Octagonal Tribuna drum and lantern over the mapped octagonal part.
  const tribuna = piecesOf(map, b).find((p) => p !== b && (p.rings[0]?.length ?? 0) >= 6);
  if (tribuna) {
    const [tx, tz] = centreOf(tribuna.rings[0] ?? []), oct = polygon(tx, tz, 2.8, 8, Math.PI / 8);
    prism(m, oct, eave, eave + metres(1.6), L.vault, L.roof);
    pyramid(m, oct, eave + metres(1.6), eave + metres(2.4), L.roof, [tx, tz]);
  }
  return UFFIZI_TOP;
}

const serlianEdge = (e: Edge, isSouthArno: boolean): boolean => isSouthArno && e.length > 4;

// Dresses a Palazzo Pitti rusticated face with heavy ashlar bands, ground portals, and balustraded arched windows.
function dressPittiEdge(m: CitySolids, e: Edge, from: number, to: number, seed: number, front: boolean): void {
  const L = PALAZZO_PITTI_LOOK;
  for (let y = Math.ceil((from + .4) / metres(2.2)) * metres(2.2); y < to - 1; y += metres(2.2)) band(m, e, y, .08, .05, L.stoneDark);
  for (const y of [metres(8.1), metres(15.6), metres(22.3), metres(34.2)]) {
    if (y > from + .8 && y < to - .3) band(m, e, y, .22, .16, L.stoneDark);
  }
  if (to > metres(30)) band(m, e, to - .25, .25, .32, L.stoneDark);
  if (e.length < metres(4.5)) return;
  const bays = Math.max(1, Math.round(e.length / metres(6))), step = e.length / bays;
  for (let i = 0; i < bays; i++) {
    const at = (i + .5) * step, w = Math.min(metres(2.6), step * .48);
    if (from < 1 && front) {
      opening(m, e, { at, y: .12, width: w * 1.12, height: metres(6.2), head: "round", glass: "#1b1815", frame: L.stoneDark });
    }
    for (const [row, wy] of [metres(9.1), metres(16.5), metres(24.8)].entries()) {
      if (wy < from + .5 || wy + metres(4.5) > to - .6) continue;
      opening(m, e, { at, y: wy, width: w, height: metres(4.4), head: "round",
        glass: illuminated(L.glass, (i + row + seed) % 5 === 0), frame: L.trim, mullions: 1, transoms: 1 });
      if (front && row === 0) band(m, e, wy - .14, .22, .18, L.marble, at - w * .58, at + w * .58);
    }
  }
}

/** Draws Palazzo Pitti: cyclopean honey-gold rusticated facade, 35 m central Brunelleschi core, and 23 m wings. */
export function drawPalazzoPitti(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = PALAZZO_PITTI_LOOK, outer = b.rings[0] ?? [], wingEave = metres(23), coreEave = metres(35);
  const { u, v, lo, hi } = orientedBox(outer), midS = (lo[0] + hi[0]) / 2, coreHalf = (hi[0] - lo[0]) * .21;

  walls(m, outer, 0, wingEave, L.stone);
  for (const e of edgesOf(outer, .4)) dressPittiEdge(m, e, 0, wingEave, b.index, e.n[0] < -.2 && e.n[1] < -.2);
  courtyardWalls(m, b.rings.slice(1), 0, wingEave, L.stoneDark, L.trim, illuminated(L.glass, false));
  cap(m, keyhole(b.rings), wingEave, L.roof, .9);

  // Low-pitched Tuscan terracotta hipped roofs over lateral wings, rondo wings, and rear courtyard wings.
  const wingRects: [number, number, number, number][] = [
    [lo[0] - 1, midS - coreHalf, lo[1] - 1, hi[1] + 1],
    [midS + coreHalf, hi[0] + 1, lo[1] - 1, hi[1] + 1],
    [midS - coreHalf, midS + coreHalf, 98, hi[1] + 1],
  ];
  for (const rect of wingRects) {
    const wing = clipLocal(outer, u, v, rect);
    if (wing.length >= 3) hipRoof(m, wing, wingEave, metres(2.1), L.roof);
  }

  // Taller 3-storey central Brunelleschi core stepping cleanly down to the 2-storey lateral wings.
  const core = clipLocal(outer, u, v, [midS - coreHalf, midS + coreHalf, lo[1] + 15, lo[1] + 30.2]);
  if (core.length >= 3) {
    walls(m, core, wingEave - .2, coreEave, L.stone);
    for (const e of edgesOf(core, .4)) dressPittiEdge(m, e, wingEave, coreEave, b.index + 7, e.n[0] < -.2 && e.n[1] < -.2);
    hipRoof(m, core, coreEave, metres(2.4), L.roof);
  }
  return PALAZZO_PITTI_TOP;
}
