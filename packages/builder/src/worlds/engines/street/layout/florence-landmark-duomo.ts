// Piazza del Duomo landmarks: Cattedrale di Santa Maria del Fiore (Duomo + Brunelleschi's Dome),
// Campanile di Giotto, and Battistero di San Giovanni. Drawn in polychrome Carrara white, Verde di Prato
// dark green, and Rosa di Maremma pink marble with Impruneta terracotta roofs and gilded bronze accents.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, centreOf, colonnade, edgesOf, facing, lathe, onEdge, opening, pilaster, polygon, prism, ridgeRoof, walls,
  type Edge,
} from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { BATTISTERO_LOOK, CAMPANILE_LOOK, DUOMO_LOOK } from "./skin-florence-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const DUOMO_TOP = 115 / CITY_UNIT;
export const CAMPANILE_TOP = 86 / CITY_UNIT;
export const BATTISTERO_TOP = 44 / CITY_UNIT;

const TAU = Math.PI * 2;

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

function roseWindow(m: CitySolids, cx: number, y: number, cz: number, n: Point2, r: number, frame: string, glow: string): void {
  const s: Point2 = [-n[1], n[0]];
  const at = (a: number, b: number, out: number): Point3 => [cx + s[0] * a + n[0] * out, y + b, cz + s[1] * a + n[1] * out];
  const ring = (rad: number, out: number, sides = 16): Point3[] =>
    Array.from({ length: sides }, (_, i) => at(rad * Math.cos(i * TAU / sides), rad * Math.sin(i * TAU / sides), out));
  const light = facing(n);
  m.face(ring(r * 1.16, .03), frame, light);
  m.face(ring(r * .92, .05), illuminated(glow, true), 1);
  m.face(ring(r * .42, .07), frame, light);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a), t = r * .07;
    m.face([at(-sa * t, ca * t, .065), at(sa * t, -ca * t, .065), at(ca * r * .92 + sa * t, sa * r * .92 - ca * t, .065),
      at(ca * r * .92 - sa * t, sa * r * .92 + ca * t, .065)], frame, light);
  }
}

function gableTriangle(m: CitySolids, e: Edge, at: number, width: number, y0: number, y1: number, wall: string, trim: string): void {
  const half = width / 2, l = facing(e.n);
  const p0: Point3 = [onEdge(e, at - half, .02)[0], y0, onEdge(e, at - half, .02)[1]];
  const p1: Point3 = [onEdge(e, at + half, .02)[0], y0, onEdge(e, at + half, .02)[1]];
  const apex: Point3 = [onEdge(e, at, .02)[0], y1, onEdge(e, at, .02)[1]];
  m.face([p0, p1, apex], wall, l);
  const rim = metres(.45);
  m.face([p0, [onEdge(e, at, .05)[0], y1 + rim, onEdge(e, at, .05)[1]], [onEdge(e, at, .05)[0], y1, onEdge(e, at, .05)[1]]], trim, l);
  m.face([p1, [onEdge(e, at, .05)[0], y1, onEdge(e, at, .05)[1]], [onEdge(e, at, .05)[0], y1 + rim, onEdge(e, at, .05)[1]]], trim, l);
}

function bandTriad(m: CitySolids, e: Edge, y: number, h: number, out: number, light: string, dark: string, accent: string): void {
  band(m, e, y, h, out, dark);
  band(m, e, y + h, h * .45, out * .8, accent);
  band(m, e, y + h * 1.45, h * .6, out * .6, light);
}

/** Cattedrale di Santa Maria del Fiore and Brunelleschi's Dome. Returns DUOMO_TOP. */
export function drawDuomo(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = DUOMO_LOOK, pieces = piecesOf(map, b), outer = b.rings[0] ?? [];
  const aisleH = metres(22), naveEave = metres(34), navePeak = metres(38.5);
  // 1. Outer aisles & apsidal perimeter in polychrome Carrara/Verde/Rosa marble, capped with terracotta.
  prism(m, outer, 0, aisleH, L.marble, L.roof);
  for (const e of edgesOf(outer, .4)) {
    bandTriad(m, e, metres(4.2), metres(.45), .05, L.marble, L.serpentine, L.pinkMarble);
    bandTriad(m, e, metres(11.5), metres(.45), .05, L.marble, L.serpentine, L.pinkMarble);
    band(m, e, aisleH - metres(.8), metres(.8), .14, L.marble);
    if (e.n[0] >= -.5 && e.length > 2.2) {
      const bays = Math.max(1, Math.round(e.length / metres(7.5)));
      for (let i = 0; i <= bays; i++) pilaster(m, e, i * e.length / bays, 0, aisleH, metres(.7), .1, L.serpentine);
      for (let i = 0; i < bays; i++) {
        opening(m, e, { at: (i + .5) * e.length / bays, y: metres(5.8), width: Math.min(metres(2.6), e.length / bays * .44),
          height: metres(11.5), head: "pointed", glass: illuminated(L.glass, (i + Math.round(e.a[0])) % 3 === 0), frame: L.serpentine, mullions: 1 });
      }
    }
  }
  // 2. Nave clerestory mass (from gabled parts or west-to-dome span).
  const gables = pieces.filter((p) => p.roof === "gabled");
  const domePart = pieces.filter((p) => p.roof === "dome").sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []))[0];
  const [dx, dz] = domePart ? domePart.centre : [b.box[0] + (b.box[1] - b.box[0]) * .68, b.centre[1]];
  const naveMinX = gables.length ? Math.min(...gables.map((p) => p.box[0])) : b.box[0];
  const naveMaxX = gables.length ? Math.max(...gables.map((p) => p.box[1])) : dx;
  const naveMinZ = gables.length ? Math.min(...gables.map((p) => p.box[2])) : dz - metres(11);
  const naveMaxZ = gables.length ? Math.max(...gables.map((p) => p.box[3])) : dz + metres(11);
  const naveRing: Point2[] = [[naveMinX, naveMinZ], [naveMaxX, naveMinZ], [naveMaxX, naveMaxZ], [naveMinX, naveMaxZ]];
  walls(m, naveRing, aisleH, naveEave, L.marble);
  ridgeRoof(m, naveRing, naveEave, navePeak - naveEave, L.roof, L.marble, L.marble);
  for (const e of edgesOf(naveRing)) {
    if (Math.abs(e.n[0]) > .5) continue;
    bandTriad(m, e, aisleH + metres(2), metres(.4), .05, L.marble, L.serpentine, L.pinkMarble);
    band(m, e, naveEave - metres(.7), metres(.7), .14, L.marble);
    const bays = Math.max(2, Math.round(e.length / metres(10)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + .5) * e.length / bays, y: aisleH + metres(4.5), width: metres(3.2), height: metres(3.2),
        head: "round", glass: illuminated(L.glass, i % 2 === 0), frame: L.serpentine });
    }
  }
  // 3. Emilio De Fabris 3-portal west facade at min-x with 3 pointed gables and central rose window.
  const westPts = outer.filter((p) => p[0] <= b.box[0] + .8);
  const wz0 = westPts.length ? Math.min(...westPts.map((p) => p[1])) : b.box[2] + metres(10);
  const wz1 = westPts.length ? Math.max(...westPts.map((p) => p[1])) : b.box[3] - metres(10);
  const wx = b.box[0], wLen = Math.max(metres(30), wz1 - wz0);
  const westEdge: Edge = { a: [wx, wz1], b: [wx, wz0], length: wLen, u: [0, -1], n: [-1, 0] };
  const naveSpan = naveMaxZ - naveMinZ, midAt = wLen / 2;
  m.face([[wx - .03, aisleH, wz1], [wx - .03, aisleH, wz0], [wx - .03, naveEave, wz0], [wx - .03, naveEave, wz1]], L.marble, facing(westEdge.n));
  for (const y of [metres(6.5), metres(14), aisleH, metres(29)]) bandTriad(m, westEdge, y, metres(.45), .08, L.marble, L.serpentine, L.pinkMarble);
  for (const at of [wLen * .14, midAt - naveSpan * .45, midAt + naveSpan * .45, wLen * .86]) {
    pilaster(m, westEdge, at, 0, naveEave, metres(.9), .16, L.marble);
    pilaster(m, westEdge, at, 0, naveEave, metres(.45), .2, L.serpentine);
  }
  const portals: readonly [number, number, number][] = [[wLen * .18, metres(3.6), metres(8.2)], [midAt, metres(5.4), metres(11.8)], [wLen * .82, metres(3.6), metres(8.2)]];
  for (const [at, pw, ph] of portals) {
    opening(m, westEdge, { at, y: 0, width: pw, height: ph, head: "pointed", glass: L.door, frame: L.serpentine, mullions: 1 });
    gableTriangle(m, westEdge, at, pw * 1.25, ph + metres(.4), ph + metres(3.2), L.marble, L.serpentine);
  }
  gableTriangle(m, westEdge, wLen * .18, wLen * .28, aisleH, aisleH + metres(6), L.marble, L.serpentine);
  gableTriangle(m, westEdge, wLen * .82, wLen * .28, aisleH, aisleH + metres(6), L.marble, L.serpentine);
  gableTriangle(m, westEdge, midAt, naveSpan * .92, naveEave, navePeak + metres(4), L.marble, L.serpentine);
  const [rx, rz] = onEdge(westEdge, midAt, .03);
  roseWindow(m, rx, metres(28), rz, westEdge.n, metres(3.6), L.marble, L.lamp);
  // 4. Three radiating apsidal tribunes (N, E, S) around the crossing.
  const tribuneR = metres(10.5);
  for (const [ox, oz] of [[dx, dz - metres(25)], [dx + metres(25), dz], [dx, dz + metres(25)]] as const) {
    const tRing = polygon(ox, oz, tribuneR, 8, Math.PI / 8);
    prism(m, tRing, aisleH, metres(27), L.marble, L.roof);
    lathe(m, ox, oz, [[tribuneR * 1.02, metres(27)], [tribuneR * .65, metres(31.5)], [0, metres(34)]], 8, L.roof, Math.PI / 8);
  }
  // 5. Octagonal polychrome marble drum (to 54m) with 8 round oculi windows.
  const drumTop = metres(54), drumR = metres(23.5), drum = polygon(dx, dz, drumR, 8, Math.PI / 8);
  prism(m, drum, aisleH, drumTop, L.marble, L.marble);
  for (const e of edgesOf(drum)) {
    bandTriad(m, e, metres(38), metres(.5), .08, L.marble, L.serpentine, L.pinkMarble);
    bandTriad(m, e, metres(51.8), metres(.55), .12, L.marble, L.serpentine, L.pinkMarble);
    band(m, e, drumTop - metres(1.1), metres(1.1), .22, L.marble);
    for (const at of [metres(.5), e.length - metres(.5)]) pilaster(m, e, at, metres(34), drumTop - metres(34), metres(1.1), .16, L.serpentine);
    opening(m, e, { at: e.length / 2, y: metres(43.5), width: metres(4.4), height: metres(4.4), head: "round",
      glass: illuminated(L.glass, true), frame: L.marble });
  }
  // 6. Brunelleschi's pointed 8-sided herringbone terracotta dome (54m to 91m) in 6 curved steps + 8 marble ribs.
  const domeTop = metres(91), domeBaseR = metres(23), oculusR = metres(4.5), steps = 6;
  const domeProfile: [number, number][] = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, r = oculusR + (domeBaseR - oculusR) * Math.pow(1 - Math.pow(t, 1.55), .72);
    return [r, drumTop + (domeTop - drumTop) * t];
  });
  lathe(m, dx, dz, domeProfile, 8, L.roof, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + i * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a);
    const tx = -sa * metres(.55), tz = ca * metres(.55), out = metres(.95);
    for (let k = 0; k < steps; k++) {
      const [r0, y0] = domeProfile[k]!, [r1, y1] = domeProfile[k + 1]!;
      const p0: Point3 = [dx + ca * (r0 + out) - tx, y0, dz + sa * (r0 + out) - tz];
      const p1: Point3 = [dx + ca * (r0 + out) + tx, y0, dz + sa * (r0 + out) + tz];
      const p2: Point3 = [dx + ca * (r1 + out) + tx, y1, dz + sa * (r1 + out) + tz];
      const p3: Point3 = [dx + ca * (r1 + out) - tx, y1, dz + sa * (r1 + out) - tz];
      const b0: Point3 = [dx + ca * (r0 - .1) - tx * 1.2, y0, dz + sa * (r0 - .1) - tz * 1.2];
      const b1: Point3 = [dx + ca * (r0 - .1) + tx * 1.2, y0, dz + sa * (r0 - .1) + tz * 1.2];
      const b2: Point3 = [dx + ca * (r1 - .1) + tx * 1.2, y1, dz + sa * (r1 - .1) + tz * 1.2];
      const b3: Point3 = [dx + ca * (r1 - .1) - tx * 1.2, y1, dz + sa * (r1 - .1) - tz * 1.2];
      const l = facing([ca, sa]);
      m.face([p0, p1, p2, p3], L.marble, l + .08);
      m.face([b0, p0, p3, b3], L.marble, l * .9);
      m.face([p1, b1, b2, p2], L.marble, l * .9);
    }
  }
  // 7. White Carrara marble octagonal lantern (91m to 108m) + Verrocchio gilded bronze sphere & cross (to 114.5m).
  const lanBase = domeTop, lanColTop = metres(101.5), lanSpireTop = metres(108.5);
  prism(m, polygon(dx, dz, metres(5.1), 8, Math.PI / 8), lanBase, lanBase + metres(.8), L.marble, L.marble);
  colonnade(m, dx, dz, metres(4.2), 8, lanBase + metres(.8), lanColTop - lanBase - metres(.8), metres(.6), L.marble, Math.PI / 8);
  lathe(m, dx, dz, [[metres(2.7), lanBase + metres(.8)], [metres(2.7), lanColTop - metres(.3)]], 8, illuminated(L.lamp, true), Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + i * Math.PI / 4;
    m.box(dx + Math.cos(a) * metres(4.9), lanBase + metres(.8), dz + Math.sin(a) * metres(4.9), metres(1.4), metres(6.8), metres(.5), L.marble, a);
  }
  prism(m, polygon(dx, dz, metres(4.8), 8, Math.PI / 8), lanColTop, lanColTop + metres(.7), L.marble, L.marble);
  lathe(m, dx, dz, [[metres(4.3), lanColTop + metres(.7)], [metres(.45), lanSpireTop]], 8, L.marble, Math.PI / 8);
  lathe(m, dx, dz, [[metres(.3), lanSpireTop], [metres(1.25), metres(109.7)], [metres(.3), metres(111)]], 8, L.gold, Math.PI / 8);
  m.box(dx, metres(111), dz, metres(.28), metres(3.5), metres(.28), L.gold);
  m.box(dx, metres(112.9), dz, metres(1.8), metres(.28), metres(.28), L.gold);
  return DUOMO_TOP;
}

/** Campanile di Giotto (Giotto's Bell Tower). Returns CAMPANILE_TOP. */
export function drawCampanile(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = CAMPANILE_LOOK, ring = b.rings[0] ?? [], [cx, cz] = centreOf(ring);
  const { u, lo, hi } = orientedBox(ring), side = Math.min(hi[0] - lo[0], hi[1] - lo[1]), phase = Math.atan2(u[1], u[0]);
  const corniceBase = metres(79), terraceBase = metres(82.2), parapetTop = metres(84.7);
  // Core shaft on the mapped buttressed footprint + cardinal dressing shell.
  prism(m, ring, 0, corniceBase, L.marble, L.marble);
  const sq = polygon(cx, cz, side / Math.SQRT2, 4, phase + Math.PI / 4);
  const tiers: readonly [number, number][] = [[0, metres(14)], [metres(14), metres(28)], [metres(28), metres(43)],
    [metres(43), metres(59)], [metres(59), corniceBase]];
  for (const e of edgesOf(sq)) {
    for (const [, y1] of tiers) bandTriad(m, e, y1 - metres(.9), metres(.4), .08, L.marble, L.serpentine, L.pinkMarble);
    for (const at of [metres(.45), e.length - metres(.45)]) pilaster(m, e, at, 0, corniceBase, metres(.9), .12, L.marble);
    // Tier 1: relief panels in hexagonal/lozenge dark-green frames.
    for (let i = 0; i < 4; i++) {
      const at = (i + .5) * e.length / 4;
      opening(m, e, { at, y: metres(4.5), width: metres(1.6), height: metres(2.2), head: "square", glass: L.pinkMarble, frame: L.serpentine });
      opening(m, e, { at, y: metres(8.8), width: metres(1.5), height: metres(2), head: "square", glass: L.stoneDark, frame: L.serpentine });
    }
    // Tier 2: Gothic statue niches.
    for (let i = 0; i < 4; i++) {
      opening(m, e, { at: (i + .5) * e.length / 4, y: metres(16.5), width: metres(1.5), height: metres(6.8), head: "pointed",
        glass: L.stoneDark, frame: L.serpentine });
    }
    // Tiers 3 & 4: paired Gothic bifore windows with pointed heads & mullions.
    for (const y of [metres(31), metres(46.5)]) {
      for (const at of [e.length * .31, e.length * .69]) {
        opening(m, e, { at, y, width: metres(3.1), height: metres(8.8), head: "pointed", glass: illuminated(L.glass, true),
          frame: L.serpentine, mullions: 1 });
        gableTriangle(m, e, at, metres(3.5), y + metres(8.9), y + metres(11), L.marble, L.serpentine);
      }
    }
    // Tier 5: tall triple-lancet trifora belfry openings.
    opening(m, e, { at: e.length / 2, y: metres(61.8), width: e.length * .56, height: metres(13.2), head: "pointed",
      glass: illuminated(L.lamp, true), frame: L.marble, mullions: 2, transoms: 1 });
    gableTriangle(m, e, e.length / 2, e.length * .62, metres(75.2), metres(78.6), L.marble, L.serpentine);
  }
  // Cantilevered corbelled cornice and flat crenellated panoramic terrace (no spire).
  const corbel = polygon(cx, cz, side * 1.12 / Math.SQRT2, 4, phase + Math.PI / 4);
  prism(m, corbel, corniceBase, terraceBase, L.marble, L.roof);
  for (const e of edgesOf(corbel)) {
    band(m, e, corniceBase + metres(.4), metres(.7), .14, L.serpentine);
    const merlons = 6;
    for (let i = 0; i < merlons; i++) {
      const [mx, mz] = onEdge(e, (i + .5) * e.length / merlons, -metres(.25));
      m.box(mx, terraceBase, mz, e.length / merlons * .62, parapetTop - terraceBase, metres(.55), L.marble, Math.atan2(e.u[1], e.u[0]));
    }
  }
  return CAMPANILE_TOP;
}

/** Battistero di San Giovanni (Florence Baptistery). Returns BATTISTERO_TOP. */
export function drawBattistero(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = BATTISTERO_LOOK, pieces = piecesOf(map, b);
  const octPart = pieces.filter((p) => p.roof === "pyramidal").sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []))[0];
  const [cx, cz] = octPart ? [(octPart.box[0] + octPart.box[1]) / 2, (octPart.box[2] + octPart.box[3]) / 2] : b.centre;
  const rOct = octPart ? ((octPart.box[1] - octPart.box[0]) + (octPart.box[3] - octPart.box[2])) / 4 / Math.cos(Math.PI / 8) : metres(17.5);
  const wallTop = metres(31), roofApex = metres(37.2), lanTop = metres(42.5);
  const oct = polygon(cx, cz, rOct, 8, Math.PI / 8);
  prism(m, oct, 0, wallTop, L.marble, L.marble);
  // Three bichrome Romanesque tiers + gilded East Gates of Paradise on +x face.
  for (const e of edgesOf(oct)) {
    band(m, e, metres(10.2), metres(.65), .12, L.serpentine);
    band(m, e, metres(22.8), metres(.65), .12, L.serpentine);
    band(m, e, wallTop - metres(.9), metres(.9), .16, L.marble);
    for (let i = 0; i <= 3; i++) pilaster(m, e, i * e.length / 3, 0, metres(22.8), metres(.6), .08, L.serpentine);
    for (let i = 0; i < 3; i++) {
      const at = (i + .5) * e.length / 3;
      const isEastGate = e.n[0] > .85 && i === 1, isPortal = Math.abs(e.n[1]) > .85 && i === 1;
      if (isEastGate) {
        opening(m, e, { at, y: 0, width: metres(3.6), height: metres(6.8), head: "square", glass: L.gold, frame: L.serpentine, mullions: 1 });
      } else if (isPortal) {
        opening(m, e, { at, y: 0, width: metres(3.2), height: metres(6.4), head: "square", glass: L.stoneDark, frame: L.serpentine, mullions: 1 });
      } else {
        opening(m, e, { at, y: metres(1.2), width: e.length * .22, height: metres(7.5), head: "round", glass: L.marble, frame: L.serpentine });
      }
      opening(m, e, { at, y: metres(12.8), width: e.length * .2, height: metres(5.5), head: i === 1 ? "round" : "square",
        glass: illuminated(L.glass, i === 1), frame: L.serpentine });
      opening(m, e, { at, y: metres(24.5), width: e.length * .22, height: metres(4.5), head: "square", glass: L.marble, frame: L.serpentine });
    }
  }
  // Western rectangular scarsella apse on min-x side.
  const scarsella = pieces.find((p) => p.roof === "gabled");
  const sRing: Point2[] = scarsella?.rings[0]?.length ? scarsella.rings[0]
    : [[cx - rOct * 1.15, cz - metres(6.5)], [cx - rOct * .85, cz - metres(6.5)], [cx - rOct * .85, cz + metres(6.5)], [cx - rOct * 1.15, cz + metres(6.5)]];
  const sH = metres(15);
  walls(m, sRing, 0, sH, L.marble);
  ridgeRoof(m, sRing, sH, metres(3), L.roof, L.marble);
  for (const e of edgesOf(sRing)) {
    if (e.n[0] < -.5) {
      band(m, e, metres(10.2), metres(.6), .1, L.serpentine);
      opening(m, e, { at: e.length / 2, y: metres(4), width: metres(2.8), height: metres(4.5), head: "round", glass: L.glass, frame: L.serpentine });
    }
  }
  // White Carrara marble shallow 8-sided pyramidal roof + octagonal lantern + gilded orb.
  lathe(m, cx, cz, [[rOct * 1.03, wallTop], [metres(2.9), roofApex]], 8, L.roof, Math.PI / 8);
  colonnade(m, cx, cz, metres(2.4), 8, roofApex, metres(3.3), metres(.28), L.marble, Math.PI / 8);
  lathe(m, cx, cz, [[metres(1.5), roofApex], [metres(1.5), roofApex + metres(3.1)]], 8, illuminated(L.lamp, true), Math.PI / 8);
  lathe(m, cx, cz, [[metres(2.7), roofApex + metres(3.3)], [metres(.25), lanTop], [metres(.55), lanTop + metres(.6)], [0, lanTop + metres(1.1)]],
    8, L.marble, Math.PI / 8);
  lathe(m, cx, cz, [[metres(.2), lanTop], [metres(.65), lanTop + metres(.6)], [0, lanTop + metres(1.3)]], 8, L.gold, Math.PI / 8);
  return BATTISTERO_TOP;
}
