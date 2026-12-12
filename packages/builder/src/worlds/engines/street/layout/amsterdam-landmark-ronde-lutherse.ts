// The Ronde Lutherse Kerk on the Singel (Adriaan Dortsman, 1671; rebuilt after the fire of 1822 to Jan de Greef's dome),
// the city's "Koepelkerk", drawn from its mapped parts at the heights the 3D BAG measures: a round drum of dark red
// brick about 49 m across whose west side rises from the canal bank to 24 m, a lower brick body wrapped round its east
// side to about 18 m under a ring roof that rises to the drum, tall round-headed windows in white frames in both, and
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
// The heights the 3D BAG measures: the body's eave and where its ring roof meets the drum, the drum's cornice, the dome's
// crown, the lantern's cornice and the orb's tip.
const EAVE = metres(17.8), RING = metres(20.9), DRUM = metres(24.5), CROWN = metres(36.4), LANTERN = metres(42), TIP = metres(46.3);
export const RONDE_LUTHERSE_TOP = TIP;
// Sides of the drum and the dome, and the dome's ribs.
const SIDES = 32, RIBS = 16;

/** The church's parts: the dome (the largest domed part), the lantern on it, the body wrapped round the drum and the
 *  low annexes. */
export function rondeLutherseParts(map: CityMap, b: MapBuilding): { dome?: MapBuilding; body?: MapBuilding; annexes: MapBuilding[] } {
  const pieces = b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];
  const bySize = (list: MapBuilding[]): MapBuilding[] => [...list].sort((p, q) => ringArea(q.rings[0] ?? []) - ringArea(p.rings[0] ?? []));
  const dome = bySize(pieces.filter((p) => p.roof === "dome" && p.base < .3))[0];
  const body = bySize(pieces.filter((p) => p !== dome && p.roof !== "dome"))[0];
  return { ...(dome && { dome }), ...(body && { body }), annexes: pieces.filter((p) => p !== dome && p !== body && p.roof !== "dome" && p.base < .3) };
}

/** The drum's middle and radius: the dome's mapped outline, or the building's when it maps no dome. */
export function rondeLutherseDrum(map: CityMap, b: MapBuilding): { c: Point2; r: number } {
  const ring = (rondeLutherseParts(map, b).dome ?? b).rings[0] ?? [], c = centreOf(ring);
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
// ring roof rising from the eave to the drum. The stretches along the drum are the drum's own wall.
function drawBody(m: CitySolids, body: MapBuilding, c: Point2, r: number): void {
  const ring = body.rings[0] ?? [], far = Math.max(r + .1, ...ring.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
  const roofAt = (p: Point2): number => RING - (RING - EAVE) * Math.min(1, Math.max(0, (Math.hypot(p[0] - c[0], p[1] - c[1]) - r) / (far - r)));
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
  // Each triangle of the ring roof lit by the way it slopes: outward from the drum.
  for (const tri of earClip(ring)) {
    const [x, z] = centreOf(tri), d = Math.hypot(x - c[0], z - c[1]) || 1;
    m.face(tri.map(([px, pz]): Point3 => [px, roofAt([px, pz]) + .02, pz]), LOOK.lead, facing([(x - c[0]) / d, (z - c[1]) / d]) + .08);
  }
}

// The drum: brick to its cornice, its free foot (the canal side) with the same tall windows as the body, and a ring of
// smaller round-headed windows over the ring roof all the way round.
function drawDrum(m: CitySolids, c: Point2, r: number, body: MapBuilding | undefined): void {
  const ring = polygon(c[0], c[1], r, SIDES);
  edgesOf(ring).forEach((e, i) => {
    const mid = onEdge(e, e.length / 2, .3), covered = !!body && inFootprint(mid, body.rings);
    const foot = covered ? RING : 0;
    m.face([[e.a[0], foot, e.a[1]], [e.b[0], foot, e.b[1]], [e.b[0], DRUM, e.b[1]], [e.a[0], DRUM, e.a[1]]], LOOK.brick, facing(e.n));
    if (!covered) {
      band(m, e, 0, metres(1.2), .12, LOOK.stone);
      band(m, e, EAVE - .2, .2, .12, LOOK.stone);
      if (i % 2 === 0) tallWindow(m, e, e.length / 2, metres(3.2), EAVE - metres(3), i % 8 === 2);
    }
    if (i % 2 === 1) opening(m, e, { at: e.length / 2, y: RING + .3, width: Math.min(metres(1.6), e.length * .7), height: DRUM - RING - .75,
      head: "round", glass: illuminated(LOOK.glass, i % 6 === 1), frame: LOOK.trim, mullions: 1 });
  });
  lathe(m, c[0], c[1], [[r + .05, DRUM - .3], [r + .22, DRUM - .1], [r + .22, DRUM + .05], [r - .05, DRUM + .1]], SIDES, LOOK.stone);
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
