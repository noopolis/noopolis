// Three civic landmarks of Berlin drawn in full detail: Brandenburger Tor (Carl Gotthard Langhans, 1791),
// Reichstagsgebaeude (Paul Wallot / Norman Foster, 1894 / 1999) and Rotes Rathaus (Hermann Friedrich Waesemann, 1869).
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { earClip, inFootprint, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, centreOf, clock, edgesOf, facing, lathe, onEdge, opening, pilaster, polygon, prism, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const metres = (m: number): number => m / CITY_UNIT;
export const BRANDENBURGER_ATTIC = metres(20.3);
export const REICHSTAG_CORNICE = metres(26);
export const ROTES_RATHAUS_CORNICE = metres(27);

export const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

/** A classical triangular pediment standing on an edge at height `y`, rising `rise`. */
export function pediment(m: CitySolids, e: Edge, y: number, rise: number, wall: Material, trim: Material, tymp: Material): void {
  const half = e.length / 2 - .08, at = (s: number, h: number, o: number): Point3 => {
    const [x, z] = onEdge(e, e.length / 2 + s, o);
    return [x, y + h, z];
  };
  m.face([at(-half, 0, .02), at(half, 0, .02), at(0, rise, .02)], wall, facing(e.n));
  m.face([at(-half, 0, -.04), at(0, rise, -.04), at(half, 0, -.04)], wall, facing([-e.n[0], -e.n[1]]));
  m.face([at(-half + .35, .18, .08), at(half - .35, .18, .08), at(0, rise - .38, .08)], tymp, facing(e.n) + .04);
  for (const side of [-1, 1]) {
    m.face([at(side * (half + .18), -.04, .18), at(0, rise + .12, .18), at(0, rise - .1, .18), at(side * (half - .08), .08, .18)], trim, facing(e.n) + .06);
  }
}

/** A flight of monumental stone steps protruding `depth` in front of an edge from `y0` to `y1`. */
export function stairSteps(m: CitySolids, e: Edge, from: number, to: number, y0: number, y1: number, depth: number, color: Material): void {
  const count = Math.max(3, Math.round((y1 - y0) / .18)), yaw = Math.atan2(e.u[1], e.u[0]), width = to - from;
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / count, stepOut = depth * (1 - i / count);
    const [x, z] = onEdge(e, (from + to) / 2, stepOut / 2);
    m.box(x, y0, z, width, (y1 - y0) * t, stepOut, color, yaw);
  }
}

function doricColumn(m: CitySolids, x: number, z: number, y0: number, y1: number, r: number, color: Material): void {
  const capH = r * .8, shaftTop = y1 - capH;
  m.box(x, y0, z, r * 2.5, r * .4, r * 2.5, P.plinth);
  lathe(m, x, z, [[r, y0 + r * .4], [r * .95, (y0 + shaftTop) * .5], [r * .82, shaftTop], [r * 1.15, shaftTop + capH * .55], [r * 1.18, y1]], 10, color);
  m.box(x, shaftTop + capH * .55, z, r * 2.35, capH * .45, r * 2.35, color);
}

/** Brandenburger Tor: 12 Doric columns, 5 portals, triglyph entablature, attic, guardhouses and east-facing Quadriga. */
export function drawBrandenburgerTor(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], { u, v, lo, hi } = orientedBox(outer), yaw = Math.atan2(u[1], u[0]);
  const east: Point2 = v[0] > 0 ? v : [-v[0], -v[1]];
  const toWorld = (s: number, t: number): Point2 => [u[0] * s + v[0] * t, u[1] * s + v[1] * t];
  const midS = (lo[0] + hi[0]) / 2, midT = (lo[1] + hi[1]) / 2, lenS = hi[0] - lo[0], widT = hi[1] - lo[1];
  const entab = metres(13.5), friezeTop = metres(16.5), atticTop = BRANDENBURGER_ATTIC, quadTop = metres(26);

  // Six interior portal piers and twelve Doric columns forming five open passages (wider central royal passage).
  const pierOffsets = [-.48, -.31, -.13, .13, .31, .48].map((f) => midS + f * lenS);
  const pierDepth = widT * .56, colOffset = widT * .41;
  for (let i = 0; i < pierOffsets.length; i++) {
    const s = pierOffsets[i]!, outerPier = i === 0 || i === pierOffsets.length - 1;
    const [px, pz] = toWorld(s, midT), thickness = outerPier ? metres(2.5) : metres(1.85);
    m.box(px, 0, pz, thickness, entab, pierDepth, P.sandstone, yaw);
    m.box(px, 0, pz, thickness + .08, metres(1.2), pierDepth + .08, P.plinth, yaw);
    m.box(px, entab - .25, pz, thickness + .1, .25, pierDepth + .1, P.sandstonePale, yaw);
    for (const side of [-1, 1]) {
      const [cx, cz] = toWorld(s, midT + side * colOffset);
      doricColumn(m, cx, cz, 0, entab, metres(.74), P.sandstone);
    }
  }

  // Flanking Doric guardhouse pavilions tucked cleanly at the north and south ends of the gatehouse.
  for (const dir of [-1, 1]) {
    const gs = midS + dir * (lenS * .46), [gx, gz] = toWorld(gs, midT);
    m.box(gx, 0, gz, metres(2.6), metres(8.6), widT * 1.04, P.sandstone, yaw);
    m.box(gx, metres(8.6), gz, metres(2.8), metres(.8), widT * 1.08, P.sandstonePale, yaw);
    for (const side of [-1, 1]) {
      const [px, pz] = toWorld(gs, midT + side * widT * .56);
      doricColumn(m, px, pz, 0, metres(8.6), metres(.38), P.sandstonePale);
    }
  }

  // Continuous entablature, triglyph frieze and overhanging cornice.
  prism(m, outer, entab, friezeTop, P.sandstone, P.sandstonePale);
  for (const e of edgesOf(outer, .4)) {
    band(m, e, entab, .22, .12, P.sandstonePale);
    band(m, e, friezeTop - .22, .26, .24, P.sandstonePale);
    band(m, e, entab + .32, .18, .08, illuminated(P.lampWarm, true));
    const count = Math.max(2, Math.round(e.length / metres(1.4)));
    for (let k = 0; k < count; k++) pilaster(m, e, (k + .5) * e.length / count, entab + .6, friezeTop - entab - .95, .14, .08, P.plinth);
  }

  // Stepped attic over the central bays and plinth carrying the Quadriga.
  const atticHalfS = lenS * .34, atticHalfT = widT * .42;
  const atticRing: Point2[] = [
    toWorld(midS - atticHalfS, midT - atticHalfT), toWorld(midS + atticHalfS, midT - atticHalfT),
    toWorld(midS + atticHalfS, midT + atticHalfT), toWorld(midS - atticHalfS, midT + atticHalfT),
  ];
  prism(m, atticRing, friezeTop, atticTop - metres(1.2), P.sandstone, P.sandstonePale);
  const [qx, qz] = toWorld(midS, midT), eastYaw = Math.atan2(east[1], east[0]);
  m.box(qx, atticTop - metres(1.2), qz, metres(9.2), metres(1.2), metres(5.6), P.sandstonePale, eastYaw);

  // Verdigris copper Quadriga facing east toward Pariser Platz: chariot, four horses and Victoria.
  const atQ = (fwd: number, side: number): Point2 => [qx + east[0] * fwd - east[1] * side, qz + east[1] * fwd + east[0] * side];
  const [cx, cz] = atQ(-metres(1.8), 0);
  m.box(cx, atticTop, cz, metres(2.1), metres(1.5), metres(2.0), P.copper, eastYaw);
  for (const side of [-1, 1]) {
    const [wx, wz] = atQ(-metres(1.8), side * metres(1.05));
    m.box(wx, atticTop, wz, metres(1.3), metres(1.3), .12, P.copperDark, eastYaw);
  }
  for (const horse of [-1.5, -.5, .5, 1.5]) {
    const [hx, hz] = atQ(metres(1.4), horse * metres(1.08));
    m.box(hx, atticTop + metres(.75), hz, metres(2.2), metres(.95), metres(.52), P.copper, eastYaw);
    const [lx, lz] = atQ(metres(2.1), horse * metres(1.08));
    m.box(lx, atticTop, lz, metres(.35), metres(.95), metres(.42), P.copperDark, eastYaw);
    const [nx, nz] = atQ(metres(2.4), horse * metres(1.08));
    m.box(nx, atticTop + metres(1.45), nz, metres(.75), metres(1.25), metres(.4), P.copper, eastYaw);
  }
  const [vx, vz] = atQ(-metres(1.4), 0);
  lathe(m, vx, vz, [[.24, atticTop + metres(1.4)], [.2, atticTop + metres(2.9)], [.12, atticTop + metres(3.6)], [0, atticTop + metres(3.8)]], 8, P.copper);
  const [sx, sz] = atQ(-metres(.9), 0);
  m.box(sx, atticTop + metres(2.2), sz, .08, quadTop - atticTop - metres(2.2), .08, P.gold);
  lathe(m, sx, sz, [[.22, quadTop - .32], [.28, quadTop - .14], [0, quadTop]], 6, P.gold);

  void map;
  return quadTop;
}

/** Reichstagsgebaeude: Silesian sandstone plinth, west Corinthian portico, 4 corner towers and Foster glass dome. */
export function drawReichstag(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [], cornice = REICHSTAG_CORNICE;
  const plinth = metres(4.5), bay = metres(4.8);
  walls(m, outer, 0, plinth, P.plinth);
  walls(m, outer, plinth, cornice, P.sandstone);
  for (const hole of b.rings.slice(1)) walls(m, hole, 0, cornice, P.sandstoneWarm);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.slate, .92);

  // Exterior bays, cornices and monumental west Corinthian portico facing Platz der Republik.
  const westEdge = edgesOf(outer, 1).sort((p, q) => p.n[0] - q.n[0])[0];
  for (const e of edgesOf(outer, .8)) {
    band(m, e, plinth, .22, .14, P.sandstonePale);
    band(m, e, cornice - .28, .28, .26, P.sandstonePale);
    band(m, e, metres(15), .14, .1, P.sandstonePale);
    if (e === westEdge) continue;
    const bays = Math.max(1, Math.round(e.length / bay)), step = e.length / bays;
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * step, plinth, cornice - plinth - .25, .28, .08, P.sandstonePale);
    for (let i = 0; i < bays; i++) {
      for (const [sill, h, head] of [[metres(6.2), metres(5.6), "round"], [metres(16.6), metres(5.2), "square"]] as const) {
        opening(m, e, { at: (i + .5) * step, y: sill, width: Math.min(step * .46, metres(2.2)), height: h, head,
          glass: illuminated(P.glass, (i + Math.round(sill)) % 4 === 0), frame: P.sandstonePale, mullions: 1, transoms: 1 });
      }
    }
  }
  if (westEdge) {
    const mid = westEdge.length / 2, portW = Math.min(westEdge.length * .42, metres(36)), portDepth = metres(6.5);
    stairSteps(m, westEdge, mid - portW * .44, mid + portW * .44, 0, plinth, portDepth, P.plinth);
    const yaw = Math.atan2(westEdge.u[1], westEdge.u[0]), [px, pz] = onEdge(westEdge, mid, portDepth * .42);
    m.box(px, cornice - metres(4.2), pz, portW, metres(4.2), portDepth * .85, P.sandstone, yaw);
    for (let k = 0; k < 6; k++) {
      const [cx, cz] = onEdge(westEdge, mid + (k - 2.5) * (portW * .78 / 5), portDepth * .78);
      lathe(m, cx, cz, [[metres(.9), plinth], [metres(.7), metres(18)], [metres(.98), cornice - metres(4.2)]], 10, P.sandstonePale);
    }
    pediment(m, westEdge, cornice, metres(5.8), P.sandstone, P.sandstonePale, P.plinth);
    band(m, westEdge, cornice - metres(2.4), metres(1.1), portDepth * .88, P.gold, mid - portW * .4, mid + portW * .4);
  }

  // Four 40m corner towers with domed lanterns.
  const towers = parts.filter((p) => p.roof === "flat" && p.top > cornice + 1);
  for (const tower of towers) {
    const tr = tower.rings[0] ?? [], [tx, tz] = centreOf(tr), top40 = metres(40);
    prism(m, tr, cornice, top40, P.sandstone, P.slate);
    for (const e of edgesOf(tr, .5)) {
      band(m, e, top40 - .22, .22, .16, P.sandstonePale);
      opening(m, e, { at: e.length / 2, y: cornice + metres(3), width: e.length * .4, height: metres(7), head: "round", glass: P.glass, frame: P.sandstonePale });
    }
    lathe(m, tx, tz, [[metres(4.4), top40], [metres(3.6), top40 + metres(1.8)], [metres(1.2), top40 + metres(3.2)], [0, top40 + metres(3.8)]], 8, P.copper);
  }

  // Central Foster glass-and-steel dome (40m diameter, rising to 47m) with open lattice ribs and illuminated light cone.
  const domePart = parts.find((p) => p.roof === "dome" && ringArea(p.rings[0] ?? []) > 50);
  const [dx, dz] = domePart ? centreOf(domePart.rings[0] ?? []) : b.centre;
  const domeBase = cornice - .5, domeApex = metres(47), R = metres(19.5), ribs = 16, rings = 7;
  const domePoint = (t: number, a: number): Point3 => {
    const r = R * Math.cos(t * Math.PI * .44), y = domeBase + (domeApex - domeBase) * Math.sin(t * Math.PI * .5);
    return [dx + r * Math.cos(a), y, dz + r * Math.sin(a)];
  };
  // Illuminated mirrored light cone funnel inside the dome.
  lathe(m, dx, dz, [[metres(3.2), domeBase], [metres(5.2), domeBase + metres(11)], [metres(8.2), domeApex - metres(3)]], 12,
    illuminated(P.domeGlow, true));
  // Lower translucent glass collar and spiral steel ramp rings visible through the open lattice.
  lathe(m, dx, dz, [[R, domeBase], [R * .97, domeBase + metres(3.8)]], 16, illuminated(P.glassDome, true));
  for (let s = 1; s <= 4; s++) {
    const y = domeBase + s * metres(3.8), r = R * (0.94 - s * 0.08);
    for (let i = 0; i < 12; i++) {
      const a0 = i * Math.PI / 6, a1 = (i + 1) * Math.PI / 6;
      m.face([[dx + r * Math.cos(a0), y, dz + r * Math.sin(a0)], [dx + r * Math.cos(a1), y, dz + r * Math.sin(a1)],
        [dx + (r - .5) * Math.cos(a1), y + .12, dz + (r - .5) * Math.sin(a1)], [dx + (r - .5) * Math.cos(a0), y + .12, dz + (r - .5) * Math.sin(a0)]], P.steel);
    }
  }
  for (let i = 0; i < ribs; i++) {
    const a = i * Math.PI * 2 / ribs, w = .12;
    for (let j = 0; j < rings; j++) {
      const [x0, y0, z0] = domePoint(j / rings, a), [x1, y1, z1] = domePoint((j + 1) / rings, a);
      const nx = -Math.sin(a) * w, nz = Math.cos(a) * w;
      m.face([[x0 - nx, y0, z0 - nz], [x0 + nx, y0, z0 + nz], [x1 + nx, y1, z1 + nz], [x1 - nx, y1, z1 - nz]], P.steel, .95);
    }
  }
  for (let j = 1; j <= rings; j++) {
    const t = j / rings;
    for (let i = 0; i < ribs; i++) {
      const a0 = i * Math.PI * 2 / ribs, a1 = (i + 1) * Math.PI * 2 / ribs;
      const p0 = domePoint(t, a0), p1 = domePoint(t, a1);
      m.face([[p0[0], p0[1] - .08, p0[2]], [p1[0], p1[1] - .08, p1[2]], [p1[0], p1[1] + .08, p1[2]], [p0[0], p0[1] + .08, p0[2]]], P.steelDark);
    }
  }
  return domeApex;
}

/** Rotes Rathaus: red clinker brick courtyard block, terracotta frieze, arched windows and 74m clock tower. */
export function drawRotesRathaus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [], cornice = ROTES_RATHAUS_CORNICE;
  const plinth = metres(3.6), friezeY = metres(7.4), friezeH = metres(1.2);
  walls(m, outer, 0, plinth, P.brickDark);
  walls(m, outer, plinth, cornice, P.brick);
  for (const hole of b.rings.slice(1)) walls(m, hole, 0, cornice, P.brick);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.zinc, .9);

  for (const e of edgesOf(outer, .8)) {
    band(m, e, plinth, .2, .1, P.brickDark);
    band(m, e, friezeY, friezeH, .14, "#c86e4b");
    band(m, e, cornice - .28, .28, .24, P.brickDark);
    const bays = Math.max(2, Math.round(e.length / metres(4.2))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * step, plinth, cornice - plinth - .25, .22, .07, P.brickDark);
    for (let i = 0; i < bays; i++) {
      for (const [sill, h] of [[metres(1.2), metres(2.2)], [metres(9.6), metres(4.8)], [metres(16.6), metres(4.8)], [metres(22.6), metres(2.8)]] as const) {
        opening(m, e, { at: (i + .5) * step, y: sill, width: Math.min(step * .48, metres(1.8)), height: h, head: "round",
          glass: illuminated(P.glass, (i + Math.round(sill)) % 4 === 1), frame: "#c86e4b", mullions: 1 });
      }
    }
  }

  // 74m square central clock tower on Rathausstrasse with 4 illuminated clock dials.
  const towerPart = parts.find((p) => p.base > metres(20) && ringArea(p.rings[0] ?? []) > 10);
  const tr = towerPart?.rings[0] ?? polygon(b.centre[0], b.centre[1], metres(7), 4, Math.PI / 4);
  const [tx, tz] = centreOf(tr), gallery = metres(61), towerTop = metres(74), mastTop = metres(77);
  prism(m, tr, cornice, gallery, P.brick, P.zinc);
  for (const e of edgesOf(tr, .5)) {
    for (const at of [.15, e.length - .15]) pilaster(m, e, at, cornice, gallery - cornice, .28, .1, P.brickDark);
    band(m, e, gallery - .3, .35, .28, P.sandstonePale);
    opening(m, e, { at: e.length / 2, y: cornice + metres(4), width: e.length * .42, height: metres(12), head: "round", glass: P.glass, frame: "#c86e4b", mullions: 2 });
    const [cx, cz] = onEdge(e, e.length / 2);
    clock(m, cx, gallery - metres(4.5), cz, e.n, metres(2.1), illuminated(P.dial, true), "#22262a");
  }
  const lantern = polygon(tx, tz, metres(4.2), 4, Math.PI / 4);
  prism(m, lantern, gallery, gallery + metres(6), P.brick, P.zinc);
  lathe(m, tx, tz, [[metres(4.4), gallery + metres(6)], [metres(2.2), gallery + metres(10)], [metres(.4), towerTop]], 4, P.zinc, Math.PI / 4);
  m.box(tx, towerTop, tz, .14, mastTop - towerTop, .14, P.gold);
  void inFootprint;
  return mastTop;
}
