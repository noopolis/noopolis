// A transfer in carriage coordinates, measured in metres. The distance walked drives both feet in replay.
import { MODEL_PER_METRE, robotSeatHeight, settledStep, settledWalk, walkPhaseFromDistance, type SettledWalk } from "../../../shared/layout/index.ts";
import type { StreetPose } from "../three/street-movement.ts";

type Point = [number, number, number];

export interface PlatformDoor {
  origin: readonly number[]; heading: number; unit: number; along: number; sign: number; wall: number;
  floor: number; platform: number; edge: number; depth: number;
}
export interface PlatformAccess { points: Point[]; length: number; speed: number; start: number }
export interface PlatformRide {
  access?: PlatformAccess | undefined;
  secondsScale?: number; path?: Point[];
  id: string; door: PlatformDoor; along: number; cross: number; level: number; facing: number;
  boarding: boolean; start: number; lane: number; approach: number; pace: number;
}

const clamp = (n: number): number => Math.max(0, Math.min(1, n));
const standOffset = .34, bendTime = 1.25, gaitScale = 1 / MODEL_PER_METRE;
function world(d: PlatformDoor, x: number, y: number, z: number): Point {
  const c = Math.cos(d.heading), s = Math.sin(d.heading);
  return [d.origin[0]! + (x*c-z*s)*d.unit, d.origin[1]! + y*d.unit, d.origin[2]! + (x*s+z*c)*d.unit];
}

function waypoints(ride: PlatformRide): Point[] {
  const { door: d, boarding } = ride;
  const lane = Math.max(d.wall + .5, Math.min(d.edge + d.depth - .32, d.edge + ride.lane));
  // Wait beside the opening. The outward lane clears the inward queue before its first rider turns in.
  const skew = ride.approach, way = boarding ? 1 : -1;
  const wall = d.wall*d.sign, outside = lane*d.sign;
  const c = Math.cos(ride.facing), s = Math.sin(ride.facing);
  const standX = ride.along + standOffset * c, standZ = ride.cross + standOffset * s;
  const points: Point[] = [
    [d.along + skew*way, d.platform, outside],
    [d.along + skew*.32*way, d.platform, outside],
    [d.along, d.platform, (d.wall+.35)*d.sign],
    [d.along, d.floor, wall],
    [d.along, d.floor, 0],
    [standX, d.floor, 0],
    [standX, d.floor, standZ],
  ];
  const round: Point[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    const prior = points[i-1]!, corner = points[i]!, next = points[i+1]!;
    const aisleTurn = i === points.length - 2;
    const radius = aisleTurn ? .92 : .32, cap = aisleTurn ? .86 : .38;
    const toward = (p: Point): Point => {
      const t = Math.min(cap, radius / (Math.hypot(p[0]-corner[0], p[2]-corner[2]) || 1));
      return corner.map((v,k) => v + (p[k]!-v)*t) as Point;
    };
    const from = toward(prior), to = toward(next);
    for (let n = 0; n <= 16; n++) {
      const t = n/16, u = 1-t;
      round.push(from.map((v,k) => u*u*v + 2*u*t*corner[k]! + t*t*to[k]!) as Point);
    }
  }
  round.push(points.at(-1)!);
  return boarding ? round : round.reverse();
}

export function platformLanePoint(ride: PlatformRide): Point {
  const path = ride.path ?? waypoints(ride), p = (ride.boarding ? path[0] : path.at(-1))!;
  return world(ride.door, p[0],p[1],p[2]);
}

/** The box around the places of a path on the map: [west, east, low, high, north, south]. */
export type PathBox = readonly [number, number, number, number, number, number];

export function boxAround(points: readonly Point[]): PathBox {
  const box: [number, number, number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const point of points) for (let k = 0; k < 3; k++) {
    if (point[k]! < box[k*2]!) box[k*2] = point[k]!;
    if (point[k]! > box[k*2+1]!) box[k*2+1] = point[k]!;
  }
  return box;
}

// How far along the path each of its points lies. A path never changes once it is laid, and a full platform asks for
// its riders' places thousands of times, so each path is measured once.
const measured = new WeakMap<readonly Point[], readonly number[]>();
function distances(points: readonly Point[]): readonly number[] {
  let known = measured.get(points);
  if (!known) {
    const ends = [0];
    for (let i = 1; i < points.length; i++) ends.push(ends[i-1]! + Math.hypot(points[i]![0] - points[i-1]![0], points[i]![2] - points[i-1]![2]));
    measured.set(points, known = ends);
  }
  return known;
}
const pathLength = (points: readonly Point[]): number => distances(points).at(-1)!;

const footprints = new WeakMap<readonly Point[], PathBox>();
/** The box a rider stays in between the queue and the seat. */
export function rideBox(ride: PlatformRide): PathBox {
  const points = ride.path ?? waypoints(ride);
  let box = footprints.get(points);
  if (!box) footprints.set(points, box = boxAround(points.map(p => world(ride.door, p[0], p[1], p[2]))));
  return box;
}

function nominalAt(walk: SettledWalk, distance: number): number {
  const { ease, length, total } = walk, d = Math.min(length, Math.max(0, distance));
  if (walk.start && d < ease / 2) return Math.sqrt(2 * ease * d);
  if (walk.end && length - d < ease / 2) return total - Math.sqrt(2 * ease * (length - d));
  return d + (walk.start ? ease / 2 : 0);
}

export function timeRide(ride: PlatformRide): { crosses: number; clears: number; end: number } {
  const points = ride.path = waypoints(ride);
  const walk = settledWalk(pathLength(points), gaitScale, !ride.boarding, ride.boarding);
  let length = 0, crosses = 0, clears = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1]!, b = points[i]!;
    const span = Math.hypot(b[0]-a[0], b[2]-a[2]);
    for (const margin of [0,.48]) {
      const limit = ride.door.wall+margin, da = a[2]*ride.door.sign-limit, db = b[2]*ride.door.sign-limit;
      if (da*db <= 0 && da !== db) {
        const at = length + span * (da / (da - db));
        const time = (ride.boarding ? 0 : bendTime) + nominalAt(walk, at) / ride.pace;
        if (margin) clears = time; else crosses = time;
      }
    }
    length += span;
  }
  return { crosses, clears, end: walk.total/ride.pace + bendTime };
}

/** Sample the footprint swept by feet on the platform, including both sides of the stance. */
export function supportedApproach(ride: PlatformRide, contains: (x: number, z: number) => boolean): boolean {
  const d = ride.door, points = ride.path ?? waypoints(ride);
  for (let i = 1; i < points.length; i++) {
    const a = points[i-1]!, b = points[i]!, steps = Math.ceil(Math.hypot(b[0]-a[0], b[2]-a[2])/.15);
    for (let j = 0; j <= steps; j++) {
      const t = steps ? j/steps : 0;
      const x = a[0]+(b[0]-a[0])*t, z = a[2]+(b[2]-a[2])*t;
      if (z*d.sign < Math.max(d.edge, d.wall)+.24) continue;
      for (const offset of [-.18,.18]) {
        const [px,,pz] = world(d, x+offset, d.platform, z);
        if (!contains(px,pz)) return false;
      }
    }
  }
  return true;
}

function samplePath(points: readonly Point[], distance: number): Point {
  const target = Math.max(0, distance), ends = distances(points);
  let i = 1, last = points.length - 1;
  if (last < 1) return points.at(-1)!;
  while (i < last) {
    const middle = (i + last) >> 1;
    if (target <= ends[middle]!) last = middle; else i = middle + 1;
  }
  const a = points[i-1]!, b = points[i]!, span = Math.hypot(b[0]-a[0], b[2]-a[2]);
  const t = span ? clamp((target - ends[i-1]!) / span) : 1;
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t];
}

// Where a rider is on the way between the queue and the seat, and how far into it: settled is 1 on the seat, 0 on foot.
function progressOf(ride: PlatformRide, points: readonly Point[], elapsed: number) {
  const { boarding, pace } = ride, total = pathLength(points), walk = settledWalk(total, gaitScale, !boarding, boarding);
  const nominal = Math.max(0, elapsed - (boarding ? 0 : bendTime)) * pace, stepped = settledStep(walk, nominal, gaitScale);
  return { total, walk, nominal, stepped, length: Math.min(stepped.distance, total),
    settled: boarding ? clamp((elapsed - walk.total/pace)/bendTime) : 1-clamp(elapsed/bendTime) };
}

const onAccess = (ride: PlatformRide, elapsed: number, clock: number): PlatformAccess | undefined =>
  ride.access && (ride.boarding ? elapsed < 0 : clock >= ride.access.start) ? ride.access : undefined;

// The step along the stairs and the platform, nothing before it starts or once a leaving rider is gone.
function accessWalk(ride: PlatformRide, access: PlatformAccess, clock: number) {
  const walk = accessStep(access, clock);
  return !walk || clock < access.start || (!ride.boarding && walk.distance >= access.length) ? undefined : walk;
}

/** The place of a rider on foot, the same as platformRidePose gives; nothing for one who sits or is gone. */
export function riderOnFoot(ride: PlatformRide, clock: number): Point | undefined {
  const elapsed = clock * (ride.secondsScale ?? 1) - ride.start, access = onAccess(ride, elapsed, clock);
  if (access) return accessWalk(ride, access, clock)?.at;
  const points = ride.path ?? waypoints(ride), { length, settled } = progressOf(ride, points, elapsed);
  if (settled > 0) return;
  const p = samplePath(points, length);
  return world(ride.door, p[0], p[1], p[2]);
}

export function platformRidePose(ride: PlatformRide, clock: number, scale: number): StreetPose | undefined {
  const { door: d, boarding, id } = ride;
  const seconds = clock * (ride.secondsScale ?? 1);
  const points = ride.path ?? waypoints(ride);
  const elapsed = seconds - ride.start;
  const access = onAccess(ride, elapsed, clock);
  if (access) {
    const walk = accessWalk(ride, access, clock);
    if (!walk) return;
    const phase = walkPhaseFromDistance(walk.distance,scale);
    return { id, mode: "walk", platformFlow: true, at: walk.at, heading: walk.heading, scale, moving: walk.moving,
      stage: walk.moving ? "walking" : "waiting", groundDistance: walk.distance, stride: walk.moving ? walk.distance : 0,
      step: walk.moving ? Math.sin(phase) : 0, passing: walk.moving ? Math.cos(phase) : 0 };
  }
  const { total, walk, nominal, stepped, length, settled } = progressOf(ride, points, elapsed);
  const p = samplePath(points, length);
  const at = world(d, p[0], p[1], p[2]);
  const base = { id, mode: "walk", at, scale, platformFlow: true, ...(p[2] * d.sign <= d.wall && { surface: "carriage" }) };
  if (boarding && settled >= 1) return;
  if (settled > 0) {
    const contact = world(d, ride.along, ride.level, ride.cross);
    contact[1] -= robotSeatHeight * scale;
    const standX = ride.along + standOffset * Math.cos(ride.facing), standZ = ride.cross + standOffset * Math.sin(ride.facing);
    return { ...base, surface: "carriage", at: contact, heading: d.heading + ride.facing, posture: "seated", moving: false,
      rest: { kind: "transit", floor: Math.max(.35, ride.level - d.floor) * d.unit, back: .15 * d.unit, front: .21 * d.unit, armrest: (ride.cross < 0 ? -1 : 1) as -1 | 1 },
      sit: { settled, stand: world(d, standX, d.floor, standZ), facing: d.heading + ride.facing, rising: !boarding } };
  }
  const moving = nominal > 0 && nominal < walk.total;
  const behind = samplePath(points, Math.max(0, length - .06)), ahead = samplePath(points, Math.min(total, length + .06));
  let heading = d.heading + Math.atan2(ahead[2]-behind[2], ahead[0]-behind[0]);
  const remain = boarding ? walk.total - nominal : nominal;
  const near = clamp((1.02 - remain) / .42);
  const nearSeat = near * near * (3 - 2 * near);
  const turn = d.heading + ride.facing - heading;
  heading += nearSeat * Math.atan2(Math.sin(turn), Math.cos(turn));
  const damp = 1 - clamp((1.35 - remain) / .55);
  const amount = Math.hypot(stepped.step, stepped.passing) * damp;
  const distance = nominal * d.unit + (boarding ? ride.access?.length ?? 0 : 0), phase = walkPhaseFromDistance(distance, scale);
  return { ...base, heading, moving, ...(boarding && elapsed <= 0 && { stage: "waiting" }),
    ...(remain < .6 && { rest: { kind: "transit", floor: Math.max(.35, ride.level - d.floor) * d.unit, armrest: (ride.cross < 0 ? -1 : 1) as -1 | 1 } }),
    stride: moving ? distance : 0, groundDistance: distance, step: moving ? Math.sin(phase) * amount : 0, passing: moving ? Math.cos(phase) * amount : 0 };
}

// The length of each step of a way over the stairs, measured once.
const treads = new WeakMap<readonly Point[], readonly number[]>();
function spansOf(points: readonly Point[]): readonly number[] {
  let known = treads.get(points);
  if (!known) treads.set(points, known = points.map((b, i) => {
    const a = points[i-1] ?? b;
    return Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2]);
  }));
  return known;
}

export function accessStep(access: PlatformAccess, clock: number) {
  const spans = spansOf(access.points);
  const travelled = Math.max(0, Math.min(access.length, (clock-access.start)*access.speed));
  let remaining = travelled;
  for (let i = 1; i < access.points.length; i++) {
    const a = access.points[i-1]!, b = access.points[i]!, span = spans[i]!;
    if (remaining <= span || i === access.points.length-1) {
      const t = span ? Math.min(1,remaining/span) : 1;
      const at: Point = [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
      return { at, distance: travelled, heading: Math.atan2(b[2]-a[2],b[0]-a[0]), moving: remaining > 0 && travelled < access.length };
    }
    remaining -= span;
  }
  return;
}
