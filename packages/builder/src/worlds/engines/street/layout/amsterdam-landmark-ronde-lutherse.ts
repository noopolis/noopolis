// The Ronde Lutherse Kerk on the Singel (Adriaan Dortsman, 1671; rebuilt after the fire of 1822 to Jan de Greef's dome),
// the city's "Koepelkerk", drawn from its mapped parts at the heights the 3D BAG measures: a round drum of dark red
// brick about 25 m across whose west side rises from the canal bank to 24 m, a lower round body about 46 m across on
// the same middle wrapped round its east side to about 18 m under a ring roof (a gutter at the drum, a ridge halfway
// out, the eave at the outer wall), tall round-headed windows in white frames in both, and
// the great dome in green copper ribbed and lit by small round dormers, crowned at 46 m by a white lantern with its own
// copper cupola and a gilded orb. Today it is the conference hall of the hotel round it.
import { earClip, illuminated, inFootprint, type CitySolids, ringArea } from "../../../shared/layout/index.ts";
import { band, centreOf, edgesOf, facing, lathe, onEdge, opening, polygon, type Edge } from "./amsterdam-landmark-kit.ts";
import { drawMass } from "./amsterdam-landmark-mass.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { RONDE_LUTHERSE_LOOK as LOOK } from "./skin-amsterdam-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;
// The heights the 3D BAG measures: the body's eave, the ring roof's gutter at the drum and its ridge, the drum's cornice,
// the dome's crown, the lantern's cornice and the orb's tip.
const EAVE = metres(17.8), GUTTER = metres(18.2), RIDGE = metres(20.9), DRUM = metres(24.5), CROWN = metres(36.4), LANTERN = metres(42),
  TIP = metres(46.3);
export const RONDE_LUTHERSE_TOP = TIP;
// Sides of the drum and the dome, and the dome's ribs.
const SIDES = 32, RIBS = 16;
// Sectors of the ring roof, each cut at the ridge into its inner and outer slope.
const SECTORS = 64;

/** The church's parts: the dome (the largest domed part), the lantern on it, the body wrapped round the drum and the
 *  low annexes. */
export function rondeLutherseParts(map: CityMap, b: MapBuilding): { dome?: MapBuilding; body?: MapBuilding; annexes: MapBuilding[] } {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const bySize = (list: MapBuilding[]): MapBuilding[] => [...list].sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []));
  const dome = bySize(pieces.filter((p) => p.roof === "dome" && p.base < .3))[0];
  const body = bySize(pieces.filter((p) => p !== dome && p.roof !== "dome"))[0];
  return { ...(dome && { dome }), ...(body && { body }), annexes: pieces.filter((p) => p !== dome && p !== body && p.roof !== "dome" && p.base < .3) };
}

/** The drum's middle and radius: the circle that best fits the dome's mapped outline (its corners crowd where it was
 *  traced finely, so their mean would pull it aside), or the building's when it maps no dome. */
export function rondeLutherseDrum(map: CityMap, b: MapBuilding): { c: Point2; r: number } {
  const ring = (rondeLutherseParts(map, b).dome ?? b).rings[0] ?? [], [mx, mz] = centreOf(ring);
  // Least squares over x² + z² = 2 a x + 2 b z + k, about the corners' mean.
  let uu = 0, vv = 0, uv = 0, ur = 0, vr = 0;
  for (const [x, z] of ring) {
    const u = x - mx, v = z - mz, rr = (u * u + v * v) / 2;
    [uu, vv, uv, ur, vr] = [uu + u * u, vv + v * v, uv + u * v, ur + u * rr, vr + v * rr];
  }
  const det = uu * vv - uv * uv, c: Point2 = Math.abs(det) > 1e-9 ? [mx + (ur * vv - uv * vr) / det, mz + (uu * vr - uv * ur) / det] : [mx, mz];
  return { c, r: ring.reduce((sum, p) => sum + Math.hypot(p[0] - c[0], p[1] - c[1]), 0) / Math.max(1, ring.length) };
}

// The dome's outline from the drum's cornice to the lantern's foot: radius and height pairs, a little flatter than half
// a sphere, as the measured roof faces fall.
const domeProfile = (r: number): [number, number][] =>
  [0, .14, .3, .46, .62, .78, .9, 1].map((t) => [r * Math.cos(t * Math.PI * .42) * (1 - t * .02), DRUM + (CROWN - DRUM) * Math.sin(t * Math.PI / 2)]);

/** The church. Returns the orb's tip. */
export function drawRondeLutherse(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { body, annexes } = rondeLutherseParts(map, b), { c, r } = rondeLutherseDrum(map, b);
  if (annexes.length) drawMass(m, annexes, { roof: () => ({ kind: "flat", rise: 0 }), wall: () => LOOK.brick, roofColor: () => LOOK.lead,
    dress: (mm, e, from, to) => annexWindows(mm, e, from, to) });
  if (body) drawBody(m, body, c, r);
  drawDrum(m, c, r, body);
  drawDome(m, c, r);
  return drawLantern(m, c);
}

// Tall round-headed windows in white frames, one to a bay, with a stone plinth and a cornice.
function tallWindow(m: CitySolids, e: Edge, at: number, from: number, to: number, lit: boolean): void {
  opening(m, e, { at, y: from, width: Math.min(metres(2.4), e.length * .55), height: to - from, head: "round", glass: illuminated(LOOK.glass, lit),
    frame: LOOK.trim, mullions: 1, transoms: 3, arcSteps: 8 });
}

function annexWindows(m: CitySolids, e: Edge, from: number, to: number): void {
  const bays = Math.floor(e.length / metres(3.2));
  for (let i = 0; i < bays; i++) opening(m, e, { at: (i + .5) * e.length / bays, y: from + metres(1.2), width: metres(1.2),
    height: Math.max(.3, to - from - metres(2.4)), head: "square", glass: LOOK.glass, frame: LOOK.trim, mullions: 1, transoms: 1 });
  band(m, e, to - .14, .14, .1, LOOK.stone);
}

// The body round the drum's east side: its outer walls to the eave with a window to each stretch of the curve, and its
// ring roof, which the 3D BAG measures as a ridge round the drum halfway out, falling to a gutter at the drum and to the
// eave at the outer wall. The stretches along the drum are the drum's own wall.
function drawBody(m: CitySolids, body: MapBuilding, c: Point2, r: number): void {
  const ring = body.rings[0] ?? [], far = Math.max(r + .2, ...ring.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))), ridge = (r + far) / 2;
  const roofAt = (p: Point2): number => {
    const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
    return d < ridge ? GUTTER + (RIDGE - GUTTER) * Math.max(0, d - r) / (ridge - r) : RIDGE - (RIDGE - EAVE) * Math.min(1, (d - ridge) / (far - ridge));
  };
  let k = 0;
  for (const e of edgesOf(ring, .05)) {
    const mid: Point2 = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    if (Math.hypot(mid[0] - c[0], mid[1] - c[1]) < r + .25) continue;
    const ha = roofAt(e.a), hb = roofAt(e.b);
    m.face([[e.a[0], 0, e.a[1]], [e.b[0], 0, e.b[1]], [e.b[0], hb, e.b[1]], [e.a[0], ha, e.a[1]]], LOOK.brick, facing(e.n));
    band(m, e, 0, metres(1.2), .12, LOOK.stone);
    band(m, e, Math.min(ha, hb) - .2, .2, .16, LOOK.stone);
    if (e.length > metres(3)) tallWindow(m, e, e.length / 2, metres(3.2), Math.min(ha, hb) - metres(3), k++ % 4 === 1);
  }
  // The ring roof in narrow sectors round the drum, each slope of each sector cut to the body's outline and lit by the
  // way it falls: the inner slope towards the drum, the outer one away from it.
  const half = Math.PI / SECTORS, out = far / Math.cos(half) + 1;
  for (let i = 0; i < SECTORS; i++) {
    const a0 = i * TAU / SECTORS, a1 = a0 + TAU / SECTORS, u: Point2 = [Math.cos(a0 + half), Math.sin(a0 + half)];
    const at = (a: number, d: number): Point2 => [c[0] + Math.cos(a) * d, c[1] + Math.sin(a) * d];
    for (const [from, to, rise, inward] of [[r * .9, ridge, (RIDGE - GUTTER) / (ridge - r), true], [ridge, out, (RIDGE - EAVE) / (far - ridge), false]] as const) {
      const cell = toConvex(ring, [at(a0, from), at(a0, to), at(a1, to), at(a1, from)]);
      if (cell.length < 3) continue;
      const n = Math.hypot(rise, 1), light = .74 + .26 / n + (inward ? -1 : 1) * (rise / n) * (.1 * u[0] + .08 * u[1]);
      for (const tri of earClip(cell)) if (Math.abs(ringArea(tri)) > 1e-6) m.face(tri.map(([px, pz]): Point3 => [px, roofAt([px, pz]) + .02, pz]), LOOK.lead, light);
    }
  }
}

// The part of a polygon inside a convex one (counter-clockwise in x/z, its inside left of each edge).
function toConvex(subject: readonly Point2[], convex: readonly Point2[]): Point2[] {
  let out: Point2[] = [...subject];
  convex.forEach((a, i) => {
    const b = convex[(i + 1) % convex.length]!, side = (p: Point2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const kept: Point2[] = [];
    out.forEach((p, j) => {
      const q = out[(j + 1) % out.length]!, sp = side(p), sq = side(q);
      if (sp >= 0) kept.push(p);
      if ((sp >= 0) !== (sq >= 0)) kept.push([p[0] + (q[0] - p[0]) * sp / (sp - sq), p[1] + (q[1] - p[1]) * sp / (sp - sq)]);
    });
    out = kept;
  });
  return out;
}

// The drum: brick to its cornice, its free foot (the canal side) with the same tall windows as the body, and a ring of
// smaller round-headed windows over the ring roof all the way round.
function drawDrum(m: CitySolids, c: Point2, r: number, body: MapBuilding | undefined): void {
  const ring = polygon(c[0], c[1], r, SIDES);
  edgesOf(ring).forEach((e, i) => {
    const mid = onEdge(e, e.length / 2, .3), covered = !!body && inFootprint(mid, body.rings);
    const foot = covered ? GUTTER : 0;
    m.face([[e.a[0], foot, e.a[1]], [e.b[0], foot, e.b[1]], [e.b[0], DRUM, e.b[1]], [e.a[0], DRUM, e.a[1]]], LOOK.brick, facing(e.n));
    if (!covered) {
      band(m, e, 0, metres(1.2), .12, LOOK.stone);
      band(m, e, EAVE - .2, .2, .12, LOOK.stone);
      if (i % 2 === 0) tallWindow(m, e, e.length / 2, metres(3.2), EAVE - metres(3), i % 8 === 2);
    }
    if (i % 2 === 1) opening(m, e, { at: e.length / 2, y: GUTTER + .3, width: Math.min(metres(1.6), e.length * .7), height: DRUM - GUTTER - .75,
      head: "round", glass: illuminated(LOOK.glass, i % 6 === 1), frame: LOOK.trim, mullions: 1 });
  });
  // The cornice's top runs in under the dome's foot, so no ring of sky shows between them from above.
  lathe(m, c[0], c[1], [[r + .05, DRUM - .3], [r + .22, DRUM - .1], [r + .22, DRUM + .05], [r - .15, DRUM + .1]], SIDES, LOOK.stone);
}

// The copper dome with its ribs and a ring of round dormers near its foot.
function drawDome(m: CitySolids, c: Point2, r: number): void {
  const profile = domeProfile(r - .1);
  lathe(m, c[0], c[1], profile, SIDES, LOOK.copper);
  for (let i = 0; i < RIBS; i++) {
    const a = i * TAU / RIBS, w = .07, u: Point2 = [Math.cos(a), Math.sin(a)], s: Point2 = [-u[1], u[0]];
    for (let k = 0; k + 1 < profile.length; k++) {
      const [r0, y0] = profile[k]!, [r1, y1] = profile[k + 1]!, at = (rr: number, y: number, side: number): Point3 =>
        [c[0] + u[0] * (rr + .04) + s[0] * side, y + .02, c[1] + u[1] * (rr + .04) + s[1] * side];
      m.face([at(r0, y0, -w), at(r0, y0, w), at(r1, y1, w), at(r1, y1, -w)], LOOK.lead, facing(u) + .04);
    }
  }
  // Round dormers between the ribs, a little up the dome, each a white rim round dark glass facing out.
  const [rd, yd] = profile[1]!, size = metres(1.1);
  for (let i = 0; i < RIBS; i += 2) {
    const a = (i + .5) * TAU / RIBS, u: Point2 = [Math.cos(a), Math.sin(a)], s: Point2 = [-u[1], u[0]];
    const disc = (radius: number, out: number): Point3[] => Array.from({ length: 10 }, (_, k): Point3 => {
      const q = k * TAU / 10;
      return [c[0] + u[0] * (rd + out) + s[0] * Math.cos(q) * radius, yd + .5 + Math.sin(q) * radius, c[1] + u[1] * (rd + out) + s[1] * Math.cos(q) * radius];
    });
    m.face(disc(size * .62, .12), LOOK.trim, facing(u));
    m.face(disc(size * .45, .16), illuminated(LOOK.glass, i % 4 === 0), facing(u));
  }
}

// The lantern: a white octagon of round-headed lights on a copper collar, its copper cupola, the gilded orb and spike.
function drawLantern(m: CitySolids, c: Point2): number {
  const r = metres(3.1), foot = CROWN - .25, octagon = polygon(c[0], c[1], r, 8, TAU / 16);
  lathe(m, c[0], c[1], [[r * 1.3, foot - .05], [r * 1.2, foot + .3], [r * 1.05, foot + .4]], 16, LOOK.copper);
  for (const e of edgesOf(octagon)) {
    m.face([[e.a[0], foot + .3, e.a[1]], [e.b[0], foot + .3, e.b[1]], [e.b[0], LANTERN, e.b[1]], [e.a[0], LANTERN, e.a[1]]], LOOK.stone, facing(e.n));
    opening(m, e, { at: e.length / 2, y: foot + .6, width: e.length * .5, height: LANTERN - foot - 1.2, head: "round",
      glass: illuminated(LOOK.glass, true), frame: LOOK.trim });
  }
  lathe(m, c[0], c[1], [[r * 1.12, LANTERN - .05], [r * 1.12, LANTERN + .2], [r * .95, LANTERN + .3]], 8, LOOK.stone, TAU / 16);
  const cupola = LANTERN + .3, orb = TIP - metres(2.6);
  lathe(m, c[0], c[1], [[r * .98, cupola], [r * .9, cupola + .45], [r * .6, cupola + .85], [r * .22, orb - .25], [.1, orb - .05]], 16, LOOK.copper);
  lathe(m, c[0], c[1], [[0, orb - .1], [.22, orb + .1], [.22, orb + .25], [0, orb + .45]], 8, LOOK.gold);
  lathe(m, c[0], c[1], [[.05, orb + .4], [0, TIP]], 4, LOOK.gold);
  return TIP;
}
