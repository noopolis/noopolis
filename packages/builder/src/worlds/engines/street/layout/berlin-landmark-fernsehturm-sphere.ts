// The Sphere café at 207 m inside the Fernsehturm's ball, in its plan's units (`k` a metre): one open room round the
// tower's lift core, under the ball's panorama glazing. The core is clad in dark wood panels between steel reveals, with
// two lift fronts in steel frames, cut open at the section height so its shafts show from above. The glazing leans in
// with the ball over a steel-clad sill and a wooden ledge, two panes to each of the ball's 24 facets on slim mullions,
// and shows the city far below and the sky over it. The outer ring of the floor is the Drehring, the turning floor
// along the windows, set with tables for two all round: the rooms' own where they lie, more at the open ends of the hall.
import {
  MODEL_PER_METRE, bodyScale, cafeTable, citySolids, inFootprint, outlook, placeFixture, selfLit, type CitySolids, type Material, type MeshFace, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { lathe } from "./amsterdam-landmark-kit.ts";
import { middleFloor } from "./berlin-landmark-fernsehturm-band.ts";
import { SPHERE_CAFE_LOOK as LOOK } from "./skin-berlin-landmarks.ts";
import type { Point3 } from "./street-path-types.ts";

const TAU = Math.PI * 2;
const FLOOR = .136;
/** The core's radius in metres, and the clear walk kept round it. */
export const SPHERE_CORE_M = 1.55, CORE_WALK_M = .35;
// Metres: the cut through the core and glazing, the sill and the lean of the glass from sill to cut, the Drehring's width.
const CUT = 2.3, SILL = .5, LEAN = .32, DREHRING = 2.3;
const FACETS = 24;

const inside = (frame: PlaceFrame, x: number, z: number, pad: number): boolean =>
  [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([dx, dz]) => inFootprint([x + dx!, z + dz!], frame.rings));
const at = (cx: number, cz: number, r: number, a: number, y: number): Point3 => [cx + r * Math.cos(a), y, cz + r * Math.sin(a)];

// A flat ring of floor from r0 to r1, each piece kept where it lies inside the footprint.
function ring(m: CitySolids, frame: PlaceFrame, cx: number, cz: number, r0: number, r1: number, y: number, color: Material, sides = 48): void {
  for (let i = 0; i < sides; i++) {
    const a = i * TAU / sides, b = (i + 1) * TAU / sides, quad = [at(cx, cz, r0, a, y), at(cx, cz, r1, a, y), at(cx, cz, r1, b, y), at(cx, cz, r0, b, y)];
    if (quad.every(([px, , pz]) => inside(frame, px!, pz!, .04))) m.face(quad, color);
  }
}

// The lift core: a plinth, dark wood panels between steel reveals up to the cut, two lift fronts facing along the hall
// (doors, steel frame, the lit floor sign over them and a call button), and the cut itself: the wall's section as a dark
// band round a concrete slab, the two lift shafts' dark mouths in it behind their doors.
function liftCore(m: CitySolids, cx: number, cz: number, k: number): void {
  if (placeFixture(m, "lift-core", [cx, FLOOR, cz], Math.PI / 2, { scale: [k, k, k] })) return;
  const r = SPHERE_CORE_M * k, top = FLOOR + CUT * k, sides = 20, step = TAU / sides;
  lathe(m, cx, cz, [[r + .02 * k, FLOOR], [r + .02 * k, FLOOR + .1 * k]], sides, LOOK.plinth, step / 2);
  const doors = [0, Math.PI];
  const facesDoor = (a: number): boolean => doors.some((d) => Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) < step);
  for (let i = 0; i < sides; i++) {
    const a0 = i * step, a1 = a0 + step, mid = a0 + step / 2;
    if (facesDoor(mid)) continue;
    m.face([at(cx, cz, r, a0, FLOOR + .1 * k), at(cx, cz, r, a1, FLOOR + .1 * k), at(cx, cz, r, a1, top), at(cx, cz, r, a0, top)], LOOK.coreWood[i % 2]!);
    // A steel reveal standing a finger's width proud at each panel joint.
    const w = .025 * k, ro = r + .012 * k, t = w / ro;
    m.face([at(cx, cz, ro, a0 - t, FLOOR + .1 * k), at(cx, cz, ro, a0 + t, FLOOR + .1 * k), at(cx, cz, ro, a0 + t, top), at(cx, cz, ro, a0 - t, top)], LOOK.coreReveal);
  }
  for (const d of doors) {
    // The lift front fills the two panels about its heading as one flat wall, the doors set in it.
    const a0 = d - step, a1 = d + step, c = [cx + r * Math.cos(d) * Math.cos(step), cz + r * Math.sin(d) * Math.cos(step)] as const;
    const half = r * Math.sin(step), tx = -Math.sin(d), tz = Math.cos(d), nx = Math.cos(d), nz = Math.sin(d);
    const p = (s: number, y: number, out = 0): Point3 => [c[0] + tx * s + nx * out, y, c[1] + tz * s + nz * out];
    m.face([at(cx, cz, r, a0, FLOOR + .1 * k), at(cx, cz, r, a1, FLOOR + .1 * k), at(cx, cz, r, a1, top), at(cx, cz, r, a0, top)], LOOK.liftFrame);
    const dw = Math.min(.55 * k, half * .45), dh = 2.05 * k, f = .07 * k;
    // Frame: jambs and head standing proud, then the two leaves with their meeting seam, then the floor sign and button.
    for (const s of [-1, 1]) m.face([p(s * (dw + f), FLOOR), p(s * dw, FLOOR), p(s * dw, FLOOR + dh, .03 * k), p(s * (dw + f), FLOOR + dh + f, .03 * k)], LOOK.liftSteel);
    m.face([p(-dw - f, FLOOR + dh + f, .03 * k), p(dw + f, FLOOR + dh + f, .03 * k), p(dw, FLOOR + dh, .03 * k), p(-dw, FLOOR + dh, .03 * k)], LOOK.liftSteel);
    m.face([p(-dw, FLOOR, .01 * k), p(dw, FLOOR, .01 * k), p(dw, FLOOR + dh, .01 * k), p(-dw, FLOOR + dh, .01 * k)], LOOK.liftSteel, .92);
    m.face([p(-.006 * k, FLOOR, .015 * k), p(.006 * k, FLOOR, .015 * k), p(.006 * k, FLOOR + dh, .015 * k), p(-.006 * k, FLOOR + dh, .015 * k)], LOOK.liftSeam);
    m.face([p(-.18 * k, FLOOR + dh + .06 * k, .035 * k), p(.18 * k, FLOOR + dh + .06 * k, .035 * k), p(.18 * k, FLOOR + dh + .16 * k, .035 * k),
      p(-.18 * k, FLOOR + dh + .16 * k, .035 * k)], selfLit(LOOK.liftLamp));
    const bx = dw + f + .14 * k;
    m.face([p(bx, FLOOR + 1.02 * k, .02 * k), p(bx + .08 * k, FLOOR + 1.02 * k, .02 * k), p(bx + .08 * k, FLOOR + 1.2 * k, .02 * k), p(bx, FLOOR + 1.2 * k, .02 * k)],
      selfLit(LOOK.liftLamp));
  }
  // The section: the wall's cut edge and the dark shafts inside it.
  lathe(m, cx, cz, [[r, top], [r * .9, top]], sides, LOOK.coreCut);
  lathe(m, cx, cz, [[r * .9, top], [0, top]], sides, LOOK.coreSlab);
  for (const d of doors) m.box(cx + Math.cos(d) * r * .45, top, cz + Math.sin(d) * r * .45, r * .55, .004, r * .7, LOOK.shaft);
}

// The panorama glazing: per facet a steel-clad sill wall, a wooden ledge on it, and over it two panes leaning in with
// the ball, a mullion at each side and in the middle, and the head rail at the cut. The panes show the city below
// and the sky (an outlook, lit by the daylight outside), a low skyline along the horizon.
function glazing(m: CitySolids, frame: PlaceFrame, cx: number, cz: number, r: number, k: number): void {
  const sill = FLOOR + SILL * k, top = FLOOR + CUT * k, rTop = r - LEAN * k, step = TAU / FACETS;
  const bands = [0, .38, .5, .62, 1] as const;
  for (let i = 0; i < FACETS; i++) {
    const a0 = i * step, a1 = a0 + step;
    if (![a0, a1, a0 + step / 2].every((a) => inside(frame, cx + r * Math.cos(a), cz + r * Math.sin(a), .06))) continue;
    m.face([at(cx, cz, r, a0, FLOOR), at(cx, cz, r, a1, FLOOR), at(cx, cz, r, a1, sill), at(cx, cz, r, a0, sill)], LOOK.sill);
    m.face([at(cx, cz, r, a0, sill), at(cx, cz, r, a1, sill), at(cx, cz, r - .28 * k, a1, sill), at(cx, cz, r - .28 * k, a0, sill)], LOOK.ledge);
    m.face([at(cx, cz, r - .28 * k, a0, sill), at(cx, cz, r - .28 * k, a1, sill), at(cx, cz, r - .28 * k, a1, sill - .05 * k),
      at(cx, cz, r - .28 * k, a0, sill - .05 * k)], LOOK.ledge, .8);
    // Each pane in bands up the glass: city, the hazy horizon, sky; a run of roofs stands on the horizon.
    const pane = (b0: number, b1: number, t0: number, t1: number, color: Material): void => {
      const ra = (t: number): number => r + .01 * k - (r + .01 * k - rTop) * t, y = (t: number): number => sill + (top - sill) * t;
      m.face([at(cx, cz, ra(t0), b0, y(t0)), at(cx, cz, ra(t0), b1, y(t0)), at(cx, cz, ra(t1), b1, y(t1)), at(cx, cz, ra(t1), b0, y(t1))], color);
    };
    for (let b = 0; b + 1 < bands.length; b++) pane(a0, a1, bands[b]!, bands[b + 1]!, outlook(LOOK.view[b]!));
    for (let j = 0; j < 6; j++) {
      const s0 = a0 + j * step / 6, s1 = s0 + step / 6, rise = .03 + ((i * 7 + j * 13) % 5) * .018;
      pane(s0 + step / 60, s1 - step / 60, bands[2] - .005, bands[2] + rise, outlook(LOOK.skyline));
    }
    // Mullions: a slim steel fin at each joint and one between the two panes, following the lean.
    for (const a of [a0, a0 + step / 2]) {
      const w = .03 * k, d = .07 * k;
      for (const [o0, o1, side] of [[-w, w, 0], [-w, -w, 1], [w, w, 1]] as const) {
        const ta = a + o0 / r, tb = a + o1 / r;
        m.face(side ? [at(cx, cz, r, ta, sill), at(cx, cz, r - d, ta, sill), at(cx, cz, rTop - d, tb, top), at(cx, cz, rTop, tb, top)]
          : [at(cx, cz, r - d, ta, sill), at(cx, cz, r - d, tb, sill), at(cx, cz, rTop - d, tb, top), at(cx, cz, rTop - d, ta, top)], LOOK.mullion);
      }
    }
    m.face([at(cx, cz, rTop, a0, top), at(cx, cz, rTop, a1, top), at(cx, cz, rTop - .1 * k, a1, top), at(cx, cz, rTop - .1 * k, a0, top)], LOOK.mullion);
  }
}

// Window tables for two on the Drehring where the hall between the rooms opens onto the glazing, their chairs along the
// ring and a pendant over each, a table every TABLE_GAP metres; the rooms on either side seat their own.
const TABLE_GAP = 2.2, TABLE_IN = 1.15;
function windowTables(m: CitySolids, frame: PlaceFrame, cx: number, cz: number, r: number, k: number): void {
  const [h0, h1] = frame.layout.hall, ring = r - TABLE_IN * k, local = citySolids(), count = Math.floor(TAU * ring / (TABLE_GAP * k));
  for (let i = 0; i < count; i++) {
    const a = i * TAU / count, x = cx + ring * Math.cos(a), z = cz + ring * Math.sin(a);
    if (z > h0 + .65 * k && z < h1 - .65 * k && inside(frame, x, z, .9 * k)) cafeTable(local, x / k, z / k, a + Math.PI / 2, true);
  }
  for (const face of local.faces) m.surface(face.points.map(([x = 0, y = 0, z = 0]): Point3 => [x * k, FLOOR + (y - .14) * k, z * k]), face.paint, face.owner);
}

/** Where the walk round the core runs, from the core's middle: the core and the clear walk round it, in plan units. */
export const coreHalf = (k: number): number => (SPHERE_CORE_M + CORE_WALK_M) * k * MODEL_PER_METRE;

/** The Sphere café's own fixtures round its rooms' furniture: floors, the middle floor's dressing, core and glazing. */
export function sphereCafe(frame: PlaceFrame, cx: number, cz: number, r: number): MeshFace[] {
  const k = bodyScale(frame.layout), m = citySolids();
  ring(m, frame, cx, cz, SPHERE_CORE_M * k, (SPHERE_CORE_M + .9) * k, FLOOR, LOOK.terrazzo);
  ring(m, frame, cx, cz, (SPHERE_CORE_M + .9) * k, r - DREHRING * k, FLOOR, LOOK.oak);
  ring(m, frame, cx, cz, r - DREHRING * k, r - DREHRING * k + .05 * k, FLOOR + .002, LOOK.drehJoint);
  ring(m, frame, cx, cz, r - DREHRING * k + .05 * k, r, FLOOR, LOOK.drehring);
  middleFloor(m, cx, cz, k, k * MODEL_PER_METRE);
  liftCore(m, cx, cz, k * MODEL_PER_METRE);
  glazing(m, frame, cx, cz, r, k * MODEL_PER_METRE);
  windowTables(m, frame, cx, cz, r, k * MODEL_PER_METRE);
  // The landmark finish sits on the same slab as the room kit.
  const shift = .14 * k - FLOOR;
  for (const face of m.faces) face.points = face.points.map(([x, y, z]) => [x!, y! + shift, z!]);
  return m.faces;
}
