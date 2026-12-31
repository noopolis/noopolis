// What stands around a crash (car-crash.ts): where its cars are at any moment, the pieces that lie on the road after it,
// the cars behind that brake and wait with a gap, and the places from which people may look on. Pure and seeded.
import { carOutline, crushAt, carPlaceOf, CAR_STATIONS, type CarBody, type CarBreak } from "./car-shell.ts";
import type { Crash } from "./car-crash.ts";

/** A car of a crash at a moment: place (m), heading, dip and lean (radians), its share of the dent, its hazard lights and how far its riders are thrown (m). */
export interface CrashPose { readonly x: number; readonly z: number; readonly heading: number; readonly dip: number; readonly lean: number; readonly share: number; readonly blink: boolean; readonly jerk: readonly [ahead: number, left: number] }

/** The car `i` of a crash `t` seconds after its start, held at both ends. */
export function crashPose(crash: Crash, i: number, t: number): CrashPose {
  const { track, hit, hazards, growth, jerk } = crash.cars[i]!, at = Math.max(0, Math.min(crash.samples - 1, t / crash.step)), k = Math.min(crash.samples - 2, Math.floor(at)), f = at - k;
  const value = (n: number): number => track[k * 5 + n]! + (track[k * 5 + 5 + n]! - track[k * 5 + n]!) * f;
  // The dent grows from the first touch on; the first sample after it has the first of `growth`.
  const since = t / crash.step - Math.floor(hit / crash.step) - 1, n = Math.floor(since), dent = (j: number): number => j < 0 ? 0 : growth[Math.min(growth.length - 1, j)] ?? 0;
  const share = t <= hit ? 0 : dent(n) + (dent(n + 1) - dent(n)) * (since - n);
  return { x: value(0), z: value(1), heading: value(2), dip: value(3), lean: value(4), share, blink: t > hazards && (t - hazards) % .72 < .40, jerk: [jerk[k * 2]! * (1 - f) + jerk[k * 2 + 2]! * f, jerk[k * 2 + 1]! * (1 - f) + jerk[k * 2 + 3]! * f] };
}

/** A piece on the road: where it broke off, where it comes to lie (x, y, z in metres), when (s), its size (m) and turn. */
export interface CrashPiece { readonly from: readonly [number, number, number]; readonly to: readonly [number, number, number]; readonly start: number; readonly flight: number; readonly size: number; readonly turn: number; readonly kind: "glass" | "amber" | "red" | "plastic" }

// Where a part sits (shares of half the width and of nose or tail, height in metres), how many pieces it makes and of what.
const SOURCES: Readonly<Record<CarBreak, readonly [x: number, z: number, y: number, pieces: number, kind: CrashPiece["kind"]]>> = {
  "headlight-left": [.72, .95, .62, 70, "glass"], "headlight-right": [-.72, .95, .62, 70, "glass"], "taillight-left": [.88, -.95, .9, 60, "red"], "taillight-right": [-.88, -.95, .9, 60, "red"],
  windscreen: [0, .35, 1.1, 26, "glass"], "rear-window": [0, -.85, 1.1, 150, "glass"], "side-window-left": [.95, .02, 1.05, 130, "glass"], "side-window-right": [-.95, .02, 1.05, 130, "glass"],
  "mirror-left": [1.05, .28, .95, 14, "plastic"], "mirror-right": [-1.05, .28, .95, 14, "plastic"],
};

/** The pieces of all cars of a crash. */
export function crashPieces(crash: Crash, bodies: readonly CarBody[]): CrashPiece[] {
  const out: CrashPiece[] = [];
  crash.cars.forEach(({ hit, wreck }, i) => {
    if (hit === Infinity) return;
    const body = bodies[i]!, now = crashPose(crash, i, hit), was = crashPose(crash, i, hit + .05), then = crashPose(crash, i, hit + .08), vx = (then.x - was.x) / .03, vz = (then.z - was.z) / .03, c = Math.cos(now.heading), s = Math.sin(now.heading);
    let n = wreck.seed;
    const random = (): number => { n = n + 0x6d2b79f5 >>> 0; let t = Math.imul(n ^ n >>> 15, 1 | n); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const throwOff = (x: number, y: number, z: number, count: number, kind: CrashPiece["kind"], big: number): void => {
      for (let k = 0; k < count; k++) {
        const wx = now.x + x * c + z * s, wz = now.z - x * s + z * c, flight = Math.sqrt(2 * y / 9.81) * (.8 + random() * .5), angle = random() * Math.PI * 2, wild = random() ** 1.6 * 2.2, slide = flight * (.35 + random() * .75);
        out.push({ from: [wx, y, wz], to: [wx + vx * slide + Math.cos(angle) * wild, .004, wz + vz * slide + Math.sin(angle) * wild], start: hit + .015 + random() * .05, flight, size: big * (.4 + random() ** 3 * 1.6), turn: random() * Math.PI * 2, kind });
      }
    };
    for (const part of wreck.broken) {
      const [x, z, y, count, kind] = SOURCES[part];
      throwOff(x * body.half, y, z * (z > 0 ? body.nose : -body.tail), count, kind, kind === "plastic" ? .05 : part.endsWith("t") && part.includes("light") ? .030 : .014);
      if (part.startsWith("headlight")) throwOff(x * body.half * 1.05, .62, body.nose * .9, 14, "amber", .026);
    }
    // Bumpers splinter where they are pushed in far.
    const ring = carOutline(body), spot = { at: 0, deep: 0 };
    for (const z of [body.nose, body.tail]) for (const x of [-.6, 0, .6]) {
      carPlaceOf(ring, x * body.half, z, spot);
      const crush = crushAt(wreck.crush, spot.at % CAR_STATIONS);
      if (crush > .1) throwOff(x * body.half, .45, z * .97, Math.round(10 + crush * 60), "plastic", .062);
    }
  });
  return out;
}

/** A wet stain that grows under a broken front: its middle (m), when it starts, how long it grows (s), how wide it gets (m) and its turn. */
export interface CrashStain { readonly at: readonly [number, number]; readonly start: number; readonly grows: number; readonly size: number; readonly turn: number }
/** Water and oil run out under every nose pushed in as far as its radiator. */
export function crashStains(crash: Crash, bodies: readonly CarBody[]): CrashStain[] {
  return crash.cars.flatMap(({ hit, wreck }, i) => {
    const body = bodies[i]!, spot = { at: 0, deep: 0 };
    carPlaceOf(carOutline(body), 0, body.nose, spot);
    const deep = Math.max(...[-10, -5, 0, 5, 10].map((k) => crushAt(wreck.crush, (spot.at + k + CAR_STATIONS) % CAR_STATIONS)));
    if (deep < .3) return [];
    const { x, z, heading } = crashPose(crash, i, crash.rest), ahead = body.nose - deep * .6, chance = wreck.seed % 101 / 101;
    return [{ at: [x + Math.sin(heading) * ahead, z + Math.cos(heading) * ahead], start: Math.max(hit + .5, crash.rest - .3), grows: 9, size: 1.3 + deep * 1.2 + chance * .4, turn: chance * 6 }];
  });
}

/** A car that drives behind: how far it is along its lane (m), its speed (m/s) and its length ahead of that place. */
export interface CarBehind { readonly at: number; readonly speed: number; readonly nose: number }
// The intelligent driver model of car following: pull away and brake at ease (m/s2), hold this gap (m) and time (s).
const PULL = 1.4, BRAKE = 2.4, GAP = 2.2, HEADWAY = 1.3, HARDEST = 8.5, TICK = 1 / 60;

/** Drives a car up behind something at `end(t)` along its lane (m) that moves with `pace(t)`; its place every 60th of a second. */
export function followCar({ at, speed, nose }: CarBehind, end: (t: number) => number, pace: (t: number) => number, seconds: number): Float32Array {
  const out = new Float32Array(Math.ceil(seconds / TICK) + 1), free = Math.max(speed, 1);
  // The slot speed can exceed the speed possible at the back of a stopped queue.
  // Such a driver has already started braking before the incident.
  const room = Math.max(0, end(0) - at - nose - GAP);
  let x = at, v = Math.min(speed, Math.sqrt(Math.max(0, pace(0)) ** 2 + 2 * HARDEST * room));
  for (let i = 0; i < out.length; i++) {
    out[i] = x;
    const t = i * TICK, gap = Math.max(.05, end(t) - x - nose), wish = GAP + Math.max(0, v * HEADWAY + v * (v - pace(t)) / (2 * Math.sqrt(PULL * BRAKE)));
    v = Math.max(0, v + Math.max(-HARDEST, PULL * (1 - (v / free) ** 4 - (wish / gap) ** 2)) * TICK);
    x += v * TICK;
  }
  return out;
}

/** How near any car of a crash ever comes to a place, from the moment `from` on (m, 0 inside a car). */
export function crashDistance(crash: Crash, bodies: readonly CarBody[], x: number, z: number, from = 0): number {
  let least = Infinity;
  for (const [i, { track }] of crash.cars.entries()) {
    const { half, nose, tail } = bodies[i]!;
    for (let k = Math.max(0, Math.floor(from / crash.step)); k < crash.samples; k += 3) {
      const dx = x - track[k * 5]!, dz = z - track[k * 5 + 1]!, h = track[k * 5 + 2]!, c = Math.cos(h), s = Math.sin(h), px = dx * c - dz * s, pz = dx * s + dz * c;
      least = Math.min(least, Math.hypot(Math.max(0, Math.abs(px) - half), Math.max(0, pz - nose, tail - pz)));
    }
  }
  return least;
}
/** Of these places, those people may stand or walk on: nobody comes nearer than `room` metres to a crash at any time. */
export const clearOfCrash = <T extends readonly [number, number]>(crash: Crash, bodies: readonly CarBody[], places: readonly T[], room = 3): T[] => places.filter(([x, z]) => crashDistance(crash, bodies, x, z) >= room);

export type RecoveryGear = { kind: "triangle" } | {
  kind: "flatbed"; amber: boolean; loaded: boolean; right?: boolean; passenger?: string; sweeping?: boolean;
  /** The skates that lift a damaged vehicle and draw it onto the bed, in metres from the cab. */
  reach: number; height: number;
};
/** Where the tow operator sweeps debris (debris-local metres) and when the sweep crosses it (s). */
export interface DebrisSweep {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
  readonly side: readonly [number, number];
  readonly start: number;
  readonly end: number;
}
/** A vehicle, its occupants and the fragments of one collision. */
export interface CrashAppearance {
  readonly crashId?: number | undefined;
  readonly pose: CrashPose;
  readonly body: CarBody;
  readonly dents: Crash["cars"][number]["wreck"];
  readonly right: boolean;
  /** Seconds since stepping down, and until the driver gets back in or boards recovery. */
  readonly driver?: { id: string; elapsed: number; returningIn?: number; board?: { at: readonly [number, number]; in: number } } | "gone";
  readonly debris?: { crash: Crash; bodies: readonly CarBody[]; at: readonly [number, number]; y?: number; time: number; sweep?: DebrisSweep };
}

const SWEEP_FADE_S = 1.6;
const pieceCache = new WeakMap<Crash, readonly (readonly [number, number])[]>();
/** Computes a sweep walk across the crash debris toward the kerb, kept behind `(limitX, limitZ)` in local metres. */
export function debrisSweepPlan(
  crash: Crash, bodies: readonly CarBody[], heading: number, kerbSign: number,
  start: number, end: number, limitX: number, limitZ: number,
): DebrisSweep {
  let pts = pieceCache.get(crash);
  if (!pts) { pts = crashPieces(crash, bodies).map(p => [p.to[0], p.to[2]] as const); pieceCache.set(crash, pts); }
  const fx = Math.cos(heading), fz = Math.sin(heading), sx = -fz * kerbSign, sz = fx * kerbSign;
  let minA = Infinity, maxA = -Infinity, minS = Infinity, maxS = -Infinity;
  for (const [px, pz] of pts) {
    const a = px * fx + pz * fz, s = px * sx + pz * sz;
    if (a < minA) minA = a; if (a > maxA) maxA = a;
    if (s < minS) minS = s; if (s > maxS) maxS = s;
  }
  if (!Number.isFinite(minA)) { const p = crashPose(crash, 0, crash.rest); minA = maxA = p.x * fx + p.z * fz; minS = maxS = p.x * sx + p.z * sz; }
  const endA = Math.min(maxA, limitX * fx + limitZ * fz), startA = Math.min(minA, endA - 2);
  const midS = (minS + maxS) * .5, startS = midS - .3, endS = Math.min(maxS, midS + .5);
  return {
    from: [fx * startA + sx * startS, fz * startA + sz * startS],
    to: [fx * endA + sx * endS, fz * endA + sz * endS],
    side: [sx, sz], start, end,
  };
}

/** Visibility (`keep` in 0..1) and kerbward push (m) of one piece at local `(x, z)` and crash time `t`. */
export function pieceSweepState(x: number, z: number, t: number, sweep?: DebrisSweep): { keep: number; dx: number; dz: number } {
  if (!sweep || t <= sweep.start) return { keep: 1, dx: 0, dz: 0 };
  const vx = sweep.to[0] - sweep.from[0], vz = sweep.to[1] - sweep.from[1], len2 = vx * vx + vz * vz;
  const u = len2 > 1e-6 ? Math.min(1, Math.max(0, ((x - sweep.from[0]) * vx + (z - sweep.from[1]) * vz) / len2)) : 0;
  const hit = sweep.start + u * (sweep.end - sweep.start);
  const p = Math.min(1, Math.max(0, (t - hit) / SWEEP_FADE_S)), e = p * p * (3 - 2 * p);
  return { keep: 1 - e, dx: sweep.side[0] * .55 * e, dz: sweep.side[1] * .55 * e };
}
