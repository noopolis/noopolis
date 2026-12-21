// An office chair on casters: it rolls back out from under the desk and swivels to face whoever sits on it, they sit
// straight down onto it, and it swivels and rolls back in with them. Standing up runs the same motion backwards.
import { smooth, type Point3 } from "../../core/index.ts";
import type { SitMotion } from "./home-place.ts";
import { citySolids, type MeshSink } from "./city-solids.ts";
import { fixtureSheet, hasInteriorKit, placeFixture, type FixtureName } from "./interior-kit.ts";
import type { RollingChair } from "./chair-types.ts";

export type { RollingChair } from "./chair-types.ts";

/** Where a rolling chair stands and faces, and how high its cushion rides over the floor. */
export interface ChairPlace { at: Point3; heading: number; cushion: number }

// Shares of the motion, 0 standing beside the chair to 1 seated and tucked in: the chair rolls out and swivels, the
// sitter sits down onto it, the two swivel and roll back in. Rolling out, it clears the desk before it swivels.
const OUT = .25, IN = .75;
/** How much longer sitting down or standing up takes at a rolling chair than at a seat that stays put. */
export const CHAIR_STRETCH = 1 / (IN - OUT);
// The seat heights an adjustable office chair reaches, in metres over the floor (BIFMA X5.1 asks 406 to 521 mm).
const LIFT = [.406, .521] as const;
// The gas column between the star base and the seat, in the kit chair's metres (blender/kit_rooms.py office_chair):
// the lift stretches it and carries the seat, back and arms with it unchanged.
const COLUMN = [.1, .38] as const;

/** The rolling chair a kit chair placed in a room makes: how far it rolls out, its swivel toward `side` (+1 to the
 * left of the way it faces, -1 to the right), its drawn cushion height and the lift it reaches, scaled as drawn. */
export function rollingChair(name: RollingChair["name"], at: Point3, heading: number, scale: readonly [number, number, number], side: number,
  id?: string): RollingChair {
  // The kit is drawn in metres, so a metre here is the chair's own height scale.
  const metre = scale[1];
  // Out far enough that its widest reach (the armrests' corners) swings clear of a desk front where its seat met it.
  const [w = .6, , d = .6] = fixtureSheet(name).size, reach = Math.hypot(w * scale[0], d * scale[2]) / 2;
  return { name, at, heading, scale, out: Math.max(.14 * metre, reach - d * scale[2] / 2 + .03 * metre), swivel: side * Math.PI / 2,
    cushion: drawnCushion(name, at, heading, scale) - at[1], travel: [LIFT[0] * metre, LIFT[1] * metre], back: drawnBack(name, at, heading, scale),
    ...(id !== undefined && { id }) };
}

// Every triangle of a kit fixture as drawn.
function drawnTriangles(name: FixtureName, at: Point3, heading: number, scale: readonly [number, number, number]): (readonly number[])[][] {
  const sink = citySolids();
  if (!placeFixture(sink, name, at, heading, { scale })) return [];
  return sink.faces.flatMap((face) => face.points.slice(1, -1).map((p, i) => [face.points[0]!, p, face.points[i + 2]!]));
}

/** How far behind a kit seat's column its backrest's face stands as drawn: the nearest face a level line back from
 * the column meets, from a hand over the cushion to a forearm higher. */
export function drawnBack(name: FixtureName, at: Point3, heading: number, scale: readonly [number, number, number]): number {
  const triangles = drawnTriangles(name, at, heading, scale), cushion = drawnCushion(name, at, heading, scale);
  const dx = -Math.cos(heading), dz = -Math.sin(heading);
  let near = Infinity;
  for (let lift = .08; lift <= .32; lift += .04) {
    const y = cushion + lift * scale[1];
    for (const [a, b, c] of triangles) {
      // The level line from the column, x = at + t d, against the triangle: solve in its plane.
      const e1 = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!], e2 = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
      const o = [at[0] - a![0]!, y - a![1]!, at[2] - a![2]!], d = [dx, 0, dz];
      const p = [d[1]! * e2[2]! - d[2]! * e2[1]!, d[2]! * e2[0]! - d[0]! * e2[2]!, d[0]! * e2[1]! - d[1]! * e2[0]!];
      const det = e1[0]! * p[0]! + e1[1]! * p[1]! + e1[2]! * p[2]!;
      if (Math.abs(det) < 1e-12) continue;
      const u = (o[0]! * p[0]! + o[1]! * p[1]! + o[2]! * p[2]!) / det;
      if (u < 0 || u > 1) continue;
      const q = [o[1]! * e1[2]! - o[2]! * e1[1]!, o[2]! * e1[0]! - o[0]! * e1[2]!, o[0]! * e1[1]! - o[1]! * e1[0]!];
      const v = (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!) / det, t = (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det;
      if (v >= 0 && u + v <= 1 && t > 0 && t < near) near = t;
    }
  }
  return Number.isFinite(near) ? near : (fixtureSheet(name).size[2] ?? .6) * scale[2] / 2;
}

/** The top of a kit seat's cushion as drawn: the highest face over its seat point below the armrests. */
export function drawnCushion(name: FixtureName, at: Point3, heading: number, scale: readonly [number, number, number]): number {
  const sheet = fixtureSheet(name), [sx = 0, sy = .5, sz = 0] = sheet.contacts.seat ?? [], below = (sheet.contacts.armrest?.[1] ?? 1) * scale[1];
  const c = Math.cos(heading - Math.PI / 2), s = Math.sin(heading - Math.PI / 2);
  const px = at[0] + sx * scale[0] * c - sz * scale[2] * s, pz = at[2] + sx * scale[0] * s + sz * scale[2] * c;
  let top = -Infinity;
  for (const [a, b, q] of drawnTriangles(name, at, heading, scale)) {
    const u = [b![0]! - a![0]!, b![2]! - a![2]!], v = [q![0]! - a![0]!, q![2]! - a![2]!], det = u[0]! * v[1]! - u[1]! * v[0]!;
    if (Math.abs(det) < 1e-12) continue;
    const dx = px - a![0]!, dz = pz - a![2]!, m = (dx * v[1]! - dz * v[0]!) / det, n = (u[0]! * dz - u[1]! * dx) / det;
    if (m < 0 || n < 0 || m + n > 1) continue;
    const y = a![1]! + m * (b![1]! - a![1]!) + n * (q![1]! - a![1]!);
    if (y < at[1] + below && y > top) top = y;
  }
  return Number.isFinite(top) ? top : at[1] + sy * scale[1];
}

/** The cushion height a sitter gets: `fits` (its seated legs, when it cannot bend them to any seat) within the lift,
 * else the chair as drawn. */
export const chairHeight = (chair: RollingChair, fits?: number): number =>
  fits === undefined ? chair.cushion : Math.min(chair.travel[1], Math.max(chair.travel[0], fits));

/** The chair `roll` of the way out (0 tucked in, 1 out and swivelled). */
export function chairAt(chair: RollingChair, roll: number): ChairPlace {
  const height = chair.height ?? chair.cushion, back = chair.out * smooth(0, .55, roll), turn = chair.swivel * smooth(.35, 1, roll);
  return { at: [chair.at[0] - back * Math.cos(chair.heading), chair.at[1], chair.at[2] - back * Math.sin(chair.heading)],
    heading: chair.heading + turn, cushion: height };
}

/** The kit chair to draw for a rolling chair `roll` of the way out with its lift `lift` of the way to the height set:
 * where, facing which way, and how far its column rises, the seat, back and arms riding on it as drawn. */
export function chairFixture(chair: RollingChair, roll: number, lift = 1): { at: Point3; heading: number; scale: readonly [number, number, number];
  lift: { from: number; to: number; by: number } } {
  const place = chairAt(chair, roll);
  return { at: place.at, heading: place.heading, scale: chair.scale,
    lift: { from: COLUMN[0], to: COLUMN[1], by: (place.cushion - chair.cushion) * lift / chair.scale[1] } };
}

/** Draws a rolling chair `roll` of the way out, its lift `lift` of the way up, as `figure` when given. */
export function placeRollingChair(m: MeshSink, chair: RollingChair, roll: number, lift: number, figure?: string): boolean {
  const { at, heading, ...options } = chairFixture(chair, roll, lift);
  return placeFixture(m, chair.name, at, heading, { ...options, ...(figure !== undefined && { figure }) });
}

/** How far a chair's lift has gone to its sitter's height at a point of a chair sit: up as the empty chair rolls out,
 * held while anyone sits, down as it rolls back in empty. */
export const chairLift = (sit: { settled: number; roll?: number | undefined }): number => sit.settled > 0 ? 1 : sit.roll ?? 0;

/** A rolling chair as someone sitting down on it, sat on it or standing up from it has moved it. */
export interface MovedChair { chair: RollingChair; roll: number; lift: number }

/** The rolling chairs people move, by id, each where they have moved it: one drawn copy each, which stands in for the
 * chair the room draws. None while the kit is not in, so the room's chair (or its stand-in) shows instead. */
export function chairsInMotion(poses: Iterable<{ sit?: (SitMotion & { chair?: RollingChair | undefined }) | undefined }>): Map<string, MovedChair> {
  const moved = new Map<string, MovedChair>();
  if (!hasInteriorKit("near") && !hasInteriorKit("far")) return moved;
  for (const { sit } of poses) {
    const chair = sit?.chair;
    if (sit && chair?.id !== undefined && !moved.has(chair.id)) moved.set(chair.id, { chair, roll: sit.roll ?? 0, lift: chairLift(sit) });
  }
  return moved;
}

/** How far a chair is rolled out and how far its sitter has sat, at a point of sitting down or standing up. */
export function chairSitting(settled: number): { roll: number; sat: number } {
  const u = Math.min(1, Math.max(0, settled));
  return { roll: smooth(0, OUT, u) - smooth(IN, 1, u), sat: Math.min(1, Math.max(0, (u - OUT) / (IN - OUT))) };
}

/** Where a point and heading carried by the chair go as it moves from tucked in to `place`. */
export function carried(chair: RollingChair, place: ChairPlace, at: readonly number[], heading: number): { at: Point3; heading: number } {
  const turn = place.heading - chair.heading, c = Math.cos(turn), s = Math.sin(turn);
  const dx = (at[0] ?? 0) - chair.at[0], dz = (at[2] ?? 0) - chair.at[2];
  return { at: [place.at[0] + dx * c - dz * s, at[1] ?? 0, place.at[2] + dx * s + dz * c], heading: heading + turn };
}

interface ChairPose { at?: readonly number[] | undefined; heading?: number | undefined; sit?: (SitMotion & { chair?: RollingChair | undefined }) | undefined }

/** A pose sitting down onto a rolling chair or standing up from it, carried where the chair is at that point, with
 * its own share of sitting. One place for each point of the motion, so seeking lands where playing does. */
export function chairSitPose<P extends ChairPose>(pose: P): P {
  const sit = pose.sit, chair = sit?.chair;
  if (!sit || !chair || pose.at?.length !== 3) return pose;
  const { roll, sat } = chairSitting(sit.settled), moved = carried(chair, chairAt(chair, roll), pose.at, pose.heading ?? chair.heading);
  return { ...pose, at: moved.at, heading: moved.heading, sit: { ...sit, settled: sat, roll } };
}
