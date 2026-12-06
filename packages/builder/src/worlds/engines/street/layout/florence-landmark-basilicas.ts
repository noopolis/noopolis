// Monumental mendicant basilicas of Florence: Basilica di Santa Croce (Niccolo Matas neo-Gothic
// polychrome marble facade + Baccani campanile) and Basilica di Santa Maria Novella (Leon Battista
// Alberti bichrome Renaissance temple facade with volutes + Romanesque-Gothic campanile and spire).
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, edgesOf, facing, lathe, onEdge, opening, pilaster, polygon, prism, ridgeRoof, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, mappedRoof, type MassStyle } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { SANTA_CROCE_LOOK, SMN_BASILICA_LOOK } from "./skin-florence-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const SANTA_CROCE_TOP = 80 / CITY_UNIT;
export const SMN_BASILICA_TOP = 70 / CITY_UNIT;

const TAU = Math.PI * 2;

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

function roseWindow(m: CitySolids, cx: number, y: number, cz: number, n: Point2, r: number, frame: string, glow: string): void {
  const s: Point2 = [-n[1], n[0]];
  const at = (a: number, b: number, out: number): Point3 => [cx + s[0] * a + n[0] * out, y + b, cz + s[1] * a + n[1] * out];
  const ring = (rad: number, out: number, sides = 16): Point3[] =>
    Array.from({ length: sides }, (_, i) => at(rad * Math.cos(i * TAU / sides), rad * Math.sin(i * TAU / sides), out));
  const l = facing(n);
  m.face(ring(r * 1.15, .03), frame, l);
  m.face(ring(r * .9, .05), illuminated(glow, true), 1);
  m.face(ring(r * .38, .07), frame, l);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a), t = r * .07;
    m.face([at(-sa * t, ca * t, .06), at(sa * t, -ca * t, .06), at(ca * r * .9 + sa * t, sa * r * .9 - ca * t, .06),
      at(ca * r * .9 - sa * t, sa * r * .9 + ca * t, .06)], frame, l);
  }
}

function gableFront(m: CitySolids, e: Edge, at: number, width: number, y0: number, y1: number, wall: string, trim: string): void {
  const half = width / 2, l = facing(e.n);
  const a2 = onEdge(e, at - half, .02), b2 = onEdge(e, at + half, .02), c2 = onEdge(e, at, .02);
  m.face([[a2[0], y0, a2[1]], [b2[0], y0, b2[1]], [c2[0], y1, c2[1]]], wall, l);
  const c3 = onEdge(e, at, .05), rim = metres(.45);
  m.face([[a2[0], y0, a2[1]], [c3[0], y1 + rim, c3[1]], [c3[0], y1, c3[1]]], trim, l);
  m.face([[b2[0], y0, b2[1]], [c3[0], y1, c3[1]], [c3[0], y1 + rim, c3[1]]], trim, l);
}

function boxFits(x: number, z: number, half: number, rings: readonly (readonly Point2[])[]): boolean {
  return inFootprint([x, z], rings) && inFootprint([x - half, z - half], rings) && inFootprint([x + half, z - half], rings)
    && inFootprint([x + half, z + half], rings) && inFootprint([x - half, z + half], rings);
}

function findTowerSite(rings: readonly (readonly Point2[])[], xRange: [number, number], zRange: [number, number],
  half: number, score: (x: number, z: number) => number, fallback: Point2): Point2 {
  let best = fallback, bestScore = -Infinity;
  const step = Math.max(.4, half * .4);
  for (let x = xRange[0]; x <= xRange[1]; x += step) {
    for (let z = zRange[0]; z <= zRange[1]; z += step) {
      if (!boxFits(x, z, half, rings)) continue;
      const s = score(x, z);
      if (s > bestScore) { bestScore = s; best = [x, z]; }
    }
  }
  return best;
}

/** Basilica di Santa Croce. Returns SANTA_CROCE_TOP. */
export function drawSantaCroce(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = SANTA_CROCE_LOOK, pieces = piecesOf(map, b);
  const body = pieces.filter((p) => ringArea(p.rings[0] ?? []) >= 4);
  const naveArea = Math.max(0, ...body.map((p) => ringArea(p.rings[0] ?? [])));
  const isNave = (p: MapBuilding): boolean => ringArea(p.rings[0] ?? []) >= naveArea * .5;
  const westLimit = b.box[0] + (b.box[1] - b.box[0]) * .28;
  const style: MassStyle = {
    roof: (p) => isNave(p) ? { kind: "ridge", rise: metres(5.5) }
      : p.roof === "gabled" ? mappedRoof(p, .6, metres(10)) : { kind: "hip", rise: metres(3.5) },
    wall: (p) => isNave(p) ? L.plaster : L.stoneDark,
    roofColor: () => L.roof,
    ridge: L.trim,
    dress(ms, e, from, to, p, gable) {
      if (e.n[0] < -.5 && e.a[0] < westLimit) return;
      if (e.length < 2 || to - from < 1.5) return;
      const bays = Math.max(1, Math.round(e.length / metres(6.8)));
      for (let i = 0; i <= bays; i++) pilaster(ms, e, i * e.length / bays, from, to - from, metres(.5), .08, L.trim);
      if (gable && isNave(p)) return;
      for (let i = 0; i < bays; i++) {
        opening(ms, e, { at: (i + .5) * e.length / bays, y: from + (to - from) * .28, width: Math.min(metres(2.1), e.length / bays * .44),
          height: (to - from) * .56, head: "pointed", glass: illuminated(L.glass, (i + p.index) % 3 === 0), frame: L.trim, mullions: 1 });
      }
    },
  };
  drawMass(m, body.length ? body : [b], style);

  // Niccolo Matas neo-Gothic polychrome Carrara white & Verde di Prato green facade on west-facing edges (n[0] < -0.5).
  const westEdges = edgesOf(b.rings[0] ?? [], .3).filter((e) => e.n[0] < -.5 && (e.a[0] + e.b[0]) / 2 < westLimit);
  if (westEdges.length) {
    const uAvg: Point2 = [westEdges[0]!.u[0], westEdges[0]!.u[1]];
    const nAvg: Point2 = [westEdges[0]!.n[0], westEdges[0]!.n[1]];
    const pts = westEdges.flatMap((e) => [e.a, e.b]);
    let minS = Infinity, maxS = -Infinity, start = pts[0]!;
    for (const p of pts) {
      const s = p[0] * uAvg[0] + p[1] * uAvg[1];
      if (s < minS) { minS = s; start = p; }
      if (s > maxS) maxS = s;
    }
    const wLen = Math.max(metres(32), maxS - minS);
    const shift = .08;
    const fStart: Point2 = [start[0] + nAvg[0] * shift, start[1] + nAvg[1] * shift];
    const end: Point2 = [fStart[0] + uAvg[0] * wLen, fStart[1] + uAvg[1] * wLen];
    const facadeEdge: Edge = { a: fStart, b: end, length: wLen, u: uAvg, n: nAvg };
    const aisleH = metres(16.5), naveH = metres(31), mid = wLen / 2;
    const fWall = (f0: number, f1: number, y0: number, y1: number): void => {
      const p0 = onEdge(facadeEdge, f0, 0), p1 = onEdge(facadeEdge, f1, 0);
      m.face([[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], L.marble, facing(nAvg));
    };
    fWall(0, wLen, 0, aisleH);
    fWall(wLen * .24, wLen * .76, aisleH, naveH);
    for (const y of [metres(6.5), metres(13.2), aisleH, metres(23.5), naveH - metres(.8)]) {
      band(m, facadeEdge, y, metres(.45), .12, L.serpentine, y > aisleH ? wLen * .24 : 0, y > aisleH ? wLen * .76 : wLen);
    }
    for (const at of [metres(.6), wLen * .24, wLen * .76, wLen - metres(.6)]) {
      const h = at > wLen * .2 && at < wLen * .8 ? naveH + metres(3) : aisleH + metres(2);
      pilaster(m, facadeEdge, at, 0, h, metres(.8), .18, L.marble);
      pilaster(m, facadeEdge, at, 0, h, metres(.38), .22, L.serpentine);
      const [px, pz] = onEdge(facadeEdge, at, .12);
      lathe(m, px, pz, [[metres(.45), h], [0, h + metres(3.2)]], 4, L.marble);
    }
    for (const [at, pw, ph] of [[wLen * .14, metres(3.2), metres(7.2)], [mid, metres(4.8), metres(10.5)], [wLen * .86, metres(3.2), metres(7.2)]] as const) {
      opening(m, facadeEdge, { at, y: 0, width: pw, height: ph, head: "pointed", glass: L.door, frame: L.serpentine, mullions: 1 });
      gableFront(m, facadeEdge, at, pw * 1.28, ph + metres(.3), ph + metres(3), L.marble, L.serpentine);
    }
    gableFront(m, facadeEdge, wLen * .12, wLen * .24, aisleH, aisleH + metres(6.5), L.marble, L.serpentine);
    gableFront(m, facadeEdge, wLen * .88, wLen * .24, aisleH, aisleH + metres(6.5), L.marble, L.serpentine);
    gableFront(m, facadeEdge, mid, wLen * .52, naveH, metres(44), L.marble, L.serpentine);
    const [rx, rz] = onEdge(facadeEdge, mid, .08);
    roseWindow(m, rx, metres(24.5), rz, nAvg, metres(3.2), L.marble, L.lamp);
  }

  // Gaetano Baccani neo-Gothic Campanile in the SE corner (max-x, max-z quadrant, inside footprint).
  const halfT = metres(3.1), rings = b.rings;
  const [tx, tz] = findTowerSite(rings, [b.centre[0], b.box[1]], [b.centre[1], b.box[3]], halfT, (x, z) => x + z,
    [b.box[1] - halfT * 2.5, b.box[3] - halfT * 2.5]);
  const { u } = orientedBox(b.rings[0] ?? []), phase = Math.atan2(u[1], u[0]) + Math.PI / 4;
  const shaft = polygon(tx, tz, halfT * Math.SQRT2, 4, phase), belfryBase = metres(44), spireBase = metres(57), spireTop = metres(78.45);
  prism(m, shaft, 0, spireBase, L.stone, L.trim);
  for (const e of edgesOf(shaft)) {
    for (const y of [metres(16), metres(30), belfryBase, spireBase - metres(.8)]) band(m, e, y, metres(.55), .14, L.trim);
    for (const at of [metres(.35), e.length - metres(.35)]) pilaster(m, e, at, 0, spireBase, metres(.6), .12, L.stoneDark);
    for (const y of [metres(20), metres(34)]) {
      opening(m, e, { at: e.length / 2, y, width: metres(1.8), height: metres(5.5), head: "pointed", glass: L.glass, frame: L.trim, mullions: 1 });
    }
    opening(m, e, { at: e.length / 2, y: belfryBase + metres(1.5), width: e.length * .54, height: metres(9), head: "pointed",
      glass: illuminated(L.lamp, true), frame: L.trim, mullions: 1 });
    gableFront(m, e, e.length / 2, e.length * .72, spireBase, spireBase + metres(3.6), L.stone, L.trim);
  }
  lathe(m, tx, tz, [[halfT * .98, spireBase], [metres(.22), spireTop]], 8, L.stone, Math.PI / 8);
  m.box(tx, spireTop, tz, metres(.2), metres(1.5), metres(.2), L.gold);
  return SANTA_CROCE_TOP;
}

/** Basilica di Santa Maria Novella. Returns SMN_BASILICA_TOP. */
export function drawSantaMariaNovella(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = SMN_BASILICA_LOOK, outer = b.rings[0] ?? [], aisleH = metres(14), naveEave = metres(23.5), navePeak = metres(28);
  // 1. Lower basilica footprint (aisles & chapels) in warm stone with terracotta roof and Gothic lancets.
  prism(m, outer, 0, aisleH, L.stoneDark, L.roof);
  for (const e of edgesOf(outer, .5)) {
    band(m, e, aisleH - metres(.6), metres(.6), .12, L.stone);
    if (e.n[1] > .6 && (e.a[1] + e.b[1]) / 2 > b.box[3] - 4) continue;
    if (e.length < 2.4) continue;
    const bays = Math.max(1, Math.round(e.length / metres(6.5)));
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * e.length / bays, 0, aisleH, metres(.48), .08, L.stone);
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + .5) * e.length / bays, y: metres(4.5), width: Math.min(metres(1.9), e.length / bays * .4),
        height: metres(7.2), head: "pointed", glass: illuminated(L.glass, i % 3 === 0), frame: L.stone, mullions: 1 });
    }
  }
  // 2. Raised S-N nave and E-W transept with pitched terracotta roofs.
  const southEdges = edgesOf(outer, .5).filter((e) => e.n[1] > .6 && (e.a[1] + e.b[1]) / 2 > b.box[3] - 4);
  const fPts: Point2[] = southEdges.length ? southEdges.flatMap((e) => [e.a, e.b])
    : [[b.box[0] + metres(4), b.box[3]], [b.box[1] - metres(4), b.box[3]]];
  const fRight = fPts.reduce((p, q) => q[0] > p[0] ? q : p, fPts[0]!);
  const fLeft = fPts.reduce((p, q) => q[0] < p[0] ? q : p, fPts[0]!);
  const fMidX = (fRight[0] + fLeft[0]) / 2, fMidZ = (fRight[1] + fLeft[1]) / 2;
  const naveHalfW = metres(6.8), naveNorthZ = b.box[2] + metres(8);
  const naveRing: Point2[] = [[fMidX - naveHalfW, naveNorthZ], [fMidX + naveHalfW, naveNorthZ], [fMidX + naveHalfW, fMidZ], [fMidX - naveHalfW, fMidZ]];
  walls(m, naveRing, aisleH, naveEave, L.stone);
  ridgeRoof(m, naveRing, naveEave, navePeak - naveEave, L.roof, L.stone, L.stone);
  for (const e of edgesOf(naveRing)) {
    if (Math.abs(e.n[1]) > .5) continue;
    const bays = Math.max(2, Math.round(e.length / metres(8)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + .5) * e.length / bays, y: aisleH + metres(3.2), width: metres(2.1), height: metres(2.1),
        head: "round", glass: illuminated(L.glass, i % 2 === 0), frame: L.stoneDark });
    }
  }
  const transRing: Point2[] = [[b.box[0] + metres(2), b.box[2] + metres(18)], [b.box[1] - metres(2), b.box[2] + metres(18)],
    [b.box[1] - metres(2), b.box[2] + metres(30)], [b.box[0] + metres(2), b.box[2] + metres(30)]];
  walls(m, transRing, aisleH, metres(21.5), L.stone);
  ridgeRoof(m, transRing, metres(21.5), metres(4), L.roof, L.stone, L.stone);

  // 3. Leon Battista Alberti's 1470 bichrome Carrara & Verde di Prato SOUTH facade (n[1] > 0.6).
  const fLen = Math.hypot(fLeft[0] - fRight[0], fLeft[1] - fRight[1]) || metres(28.3);
  const fu: Point2 = [(fLeft[0] - fRight[0]) / fLen, (fLeft[1] - fRight[1]) / fLen];
  const fnRaw: Point2 = [-fu[1], fu[0]];
  const fn: Point2 = fnRaw[1] >= 0 ? fnRaw : [-fnRaw[0], -fnRaw[1]];
  const fShift = .08;
  const fA: Point2 = [fRight[0] + fn[0] * fShift, fRight[1] + fn[1] * fShift];
  const fB: Point2 = [fLeft[0] + fn[0] * fShift, fLeft[1] + fn[1] * fShift];
  const facade: Edge = { a: fA, b: fB, length: fLen, u: fu, n: fn };
  const mid = fLen / 2, atticTop = metres(16.8), upperTop = metres(25.5), pedTop = metres(30.5);
  const sWall = (f0: number, f1: number, y0: number, y1: number): void => {
    const p0 = onEdge(facade, f0, 0), p1 = onEdge(facade, f1, 0);
    m.face([[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]]], L.stone, facing(facade.n));
  };
  sWall(0, fLen, 0, atticTop);
  sWall(fLen * .25, fLen * .75, atticTop, upperTop);
  band(m, facade, aisleH, metres(.55), .12, L.serpentine);
  band(m, facade, atticTop - metres(.5), metres(.5), .14, L.stone);
  band(m, facade, upperTop - metres(.6), metres(.6), .14, L.serpentine, fLen * .25, fLen * .75);
  // Lower order: 4 dark Prato green pilasters, central classical portal, 6 Gothic avelli arches, and attic inlaid squares.
  for (const at of [metres(.6), fLen * .34, fLen * .66, fLen - metres(.6)]) {
    pilaster(m, facade, at, 0, aisleH, metres(.9), .12, L.serpentine);
  }
  opening(m, facade, { at: mid, y: 0, width: metres(4.5), height: metres(9.8), head: "round", glass: L.door, frame: L.serpentine, mullions: 1 });
  for (const at of [fLen * .12, fLen * .23, fLen * .77, fLen * .88]) {
    opening(m, facade, { at, y: metres(.4), width: metres(2.8), height: metres(6.8), head: "pointed", glass: L.serpentine, frame: L.stone });
  }
  for (let i = 0; i < 8; i++) {
    opening(m, facade, { at: (i + .5) * fLen / 8, y: aisleH + metres(.55), width: fLen / 8 * .62, height: metres(1.6), head: "square",
      glass: L.serpentine, frame: L.stone });
  }
  // Upper temple front: 4 green-inlaid pilasters, central rose window, crowning pediment & two curved S-volutes.
  for (const at of [fLen * .27, fLen * .4, fLen * .6, fLen * .73]) {
    pilaster(m, facade, at, atticTop, upperTop - atticTop, metres(.85), .12, L.serpentine);
  }
  const [rx, rz] = onEdge(facade, mid, .05);
  roseWindow(m, rx, metres(21.2), rz, facade.n, metres(2.4), L.stone, L.lamp);
  gableFront(m, facade, mid, fLen * .52, upperTop, pedTop, L.stone, L.serpentine);
  for (const side of [-1, 1]) {
    const segs = 5;
    for (let k = 0; k < segs; k++) {
      const t0 = k / segs, t1 = (k + 1) / segs;
      const s0 = mid + side * (fLen * .25 + t0 * fLen * .23), s1 = mid + side * (fLen * .25 + t1 * fLen * .23);
      const y0 = atticTop + (upperTop - atticTop) * (1 - t0 + .16 * Math.sin(t0 * Math.PI));
      const y1 = atticTop + (upperTop - atticTop) * (1 - t1 + .16 * Math.sin(t1 * Math.PI));
      const p0 = onEdge(facade, s0, 0), p1 = onEdge(facade, s1, 0);
      m.face([[p0[0], atticTop, p0[1]], [p1[0], atticTop, p1[1]], [p1[0], y1, p1[1]], [p0[0], y0, p0[1]]], L.stone, facing(facade.n));
      const i0 = onEdge(facade, s0, .03), i1 = onEdge(facade, s1, .03);
      m.face([[i0[0], atticTop + .15, i0[1]], [i1[0], atticTop + .15, i1[1]], [i1[0], y1 - .18, i1[1]], [i0[0], y0 - .18, i0[1]]],
        L.serpentine, facing(facade.n));
    }
  }

  // 4. Romanesque-Gothic Campanile on the west flank (min-x side, near mid-north) with terracotta conical spire to 68.9m.
  const halfT = metres(3.0);
  const targetZ = b.box[2] + (b.box[3] - b.box[2]) * .28;
  const [tx, tz] = findTowerSite(outer.length ? [outer] : [], [b.box[0], b.centre[0]], [b.box[2], b.centre[1]], halfT,
    (x, z) => -x * 2 - Math.abs(z - targetZ), [b.box[0] + halfT * 1.8, targetZ]);
  const shaftTop = metres(50), spireTop = metres(68.9);
  const tRing = polygon(tx, tz, halfT * Math.SQRT2, 4, Math.PI / 4);
  prism(m, tRing, 0, shaftTop, L.stoneDark, L.stone);
  for (const e of edgesOf(tRing)) {
    for (const y of [metres(16), metres(28), metres(39), shaftTop - metres(.7)]) band(m, e, y, metres(.45), .1, L.stone);
    opening(m, e, { at: e.length / 2, y: metres(30), width: metres(2.2), height: metres(5.5), head: "round", glass: L.glass, frame: L.stone, mullions: 1 });
    opening(m, e, { at: e.length / 2, y: metres(40.5), width: e.length * .56, height: metres(7.2), head: "round",
      glass: illuminated(L.lamp, true), frame: L.stone, mullions: 2 });
    gableFront(m, e, e.length / 2, e.length * .88, shaftTop, shaftTop + metres(2.5), L.stoneDark, L.stone);
  }
  lathe(m, tx, tz, [[halfT * .96, shaftTop], [metres(.18), spireTop]], 8, L.roof, Math.PI / 8);
  m.box(tx, spireTop, tz, metres(.18), metres(1.2), metres(.18), L.gold);
  return SMN_BASILICA_TOP;
}
