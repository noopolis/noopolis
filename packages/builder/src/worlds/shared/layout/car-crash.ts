// A crash worked out once, from the last moment before it to the last car standing still: cars as stiff bodies on four
// tyres whose sheets give way where they are hit and stay pushed in (car-shell.ts). A post bends one place, a wall the
// whole face, another car shares the push by which of the two is softer. Fixed steps and a seed: the same cars, place,
// time and seed always give the same tracks, dents and broken parts, whoever looks and however fast the clock runs.
import { carPlaceOf, crushAt, carOutline, CAR_STATIONS, type CarBody, type CarBreak, type CarWreck, type Outline } from "./car-shell.ts";

/** A car before the crash: its body, its place (m), heading (radians, 0 along z), speed (m/s) and when its driver brakes (s). */
export interface CrashCar { readonly body: CarBody; readonly at: readonly [x: number, z: number]; readonly heading: number; readonly speed: number; readonly brakes?: number }
/** What stands in the way: a post or a tree (round), or a wall (a box: middle, half sizes and heading). */
export type CrashThing = { readonly at: readonly [number, number]; readonly radius: number } | { readonly at: readonly [number, number]; readonly half: readonly [number, number]; readonly heading: number };
export interface CrashInput { readonly cars: readonly CrashCar[]; readonly things?: readonly CrashThing[]; readonly seed: number; readonly wet?: boolean }

/** Five numbers a sample: x, z (m), heading, how far the nose dips and the body leans (radians). */
export interface CrashTrack { readonly track: Float32Array; readonly wreck: CarWreck; /** When it was first hit and when its hazard lights come on (s), or Infinity. */ readonly hit: number; readonly hazards: number;
  /** How much of the dent is there at each sample from the first after `hit` on, up to 1. */ readonly growth: readonly number[];
  /** How far a belted rider's chest is thrown out of the seat at each sample: ahead and to the car's left (m). */ readonly jerk: Float32Array }
export interface Crash { readonly step: number; readonly samples: number; readonly contact: number; readonly rest: number; readonly cars: readonly CrashTrack[] }

const DT = 1 / 960, EVERY = 16, LONGEST = 12, G = 9.81;
export const CRASH_STEP = DT * EVERY;
// Sheet that has not given yet moves this far (m) before it does, and gives back so much of the push on the way out.
const SPRING = .014, BACK = .42, SLOPE = 1.15;
// A car that was hit rolls with its stalled engine and rubbing sheet: this share of its weight holds it.
const DRAG = .09;
// How hard sheet rubs along what it slides on, as a share of the push, and how much more where both are bent deep.
const RUB = .45, HOOK = 1.1;
// The push (N a metre of width) at which a face gives way, and how fast it grows with the dent: nose, tail, side.
const NOSE = [52e3, 5.2e5] as const, TAIL = [42e3, 3.8e5] as const, SIDE = [26e3, 4.4e5] as const;

const random = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => { a = a + 0x6d2b79f5 >>> 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
};

class Body {
  x: number; z: number; c: number; s: number; heading: number; vx: number; vz: number; w = 0;
  fx = 0; fz = 0; turn = 0; hit = Infinity; dip = 0; dipRate = 0; lean = 0; leanRate = 0; readonly locked = [false, false, false, false];
  /** The way in (in the car's frame) of each post that stands in this car's sheet. */
  readonly pockets = new Map<CrashThing, readonly [number, number]>();
  readonly ring: Outline; readonly crush = new Float64Array(CAR_STATIONS); readonly high = new Float64Array(CAR_STATIONS); readonly way = new Float64Array(CAR_STATIONS * 2); readonly car: CrashCar; readonly brakes: number; /** How long the driver takes to brake once hit (s). */ readonly shock: number;
  /** No car is as stiff on its left as on its right. */ readonly uneven: number; readonly middle: number; readonly spin: number; readonly track: number[] = []; readonly grown: Float64Array[] = []; changed = false;
  constructor(car: CrashCar, vary: () => number) {
    const { body, heading } = car, [front, rear] = body.axles, speed = car.speed * (1 + (vary() - .5) * .02);
    this.car = car; this.ring = carOutline(body); this.heading = heading; this.c = Math.cos(heading); this.s = Math.sin(heading);
    this.middle = rear + (front - rear) * .6; // The weight lies a little ahead of the middle, over the engine.
    this.x = car.at[0] + this.s * this.middle; this.z = car.at[1] + this.c * this.middle;
    this.vx = this.s * speed; this.vz = this.c * speed;
    this.spin = body.mass * .235 * (front - rear) ** 2; this.brakes = (car.brakes ?? Infinity) + (vary() - .5) * .04; this.shock = .5 + vary() * .6; this.uneven = .93 + vary() * .14;
  }
  /** A place in the car's frame out in the world, and back. */
  out(x: number, z: number): [number, number] { const a = z - this.middle; return [this.x + x * this.c + a * this.s, this.z - x * this.s + a * this.c]; }
  into(wx: number, wz: number): [number, number] { const dx = wx - this.x, dz = wz - this.z; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c + this.middle]; }
  /** The speed of its place (wx, wz). */
  speedAt(wx: number, wz: number): [number, number] { return [this.vx + this.w * (wz - this.z), this.vz - this.w * (wx - this.x)]; }
  push(wx: number, wz: number, fx: number, fz: number): void { this.fx += fx; this.fz += fz; this.turn += (wz - this.z) * fx - (wx - this.x) * fz; }
  /** The push a metre of its outline stands at `at` once it is `deep` in. */
  strength(at: number, deep: number): number {
    const inZ = between5(this.ring, at, 3), share = inZ * inZ, [a, b] = inZ < 0 ? NOSE : TAIL;
    // Behind the crumple zone sit the engine and the cage of the cabin.
    const stiff = 1 + 2.2 * Math.max(0, deep - .48) / .3 + 9 * Math.max(0, deep - (share > .5 ? .85 : .42)) / .3;
    return ((a + b * deep) * share + (SIDE[0] + SIDE[1] * deep) * (1 - share)) * stiff * (between5(this.ring, at, 0) > 0 ? this.uneven : 2 - this.uneven);
  }
  /** Pushes the outline in to `deep` at `at` over `flat` metres to each side, pushed the way (nx, nz) of the world; the sheet beside is pulled along. */
  give(at: number, deep: number, flat: number, high: number, nx: number, nz: number): void {
    const wide = this.ring[4]!;
    for (let k = 0; k < CAR_STATIONS; k++) {
      const away = Math.abs(k - at), d = Math.min(away, CAR_STATIONS - away) * wide, c = deep - SLOPE * Math.max(0, d - flat);
      if (c > this.crush[k]!) { this.crush[k] = c; this.high[k] = Math.max(this.high[k]!, high); this.way[k * 2] = nx * this.c - nz * this.s; this.way[k * 2 + 1] = nx * this.s + nz * this.c; this.changed = true; }
    }
  }
  tyres(t: number, grip: number): void {
    const [front, rear] = this.car.body.axles, half = this.car.body.track / 2, load = this.car.body.mass * G / 4;
    for (let i = 0; i < 4; i++) {
      const [wx, wz] = this.out(i % 2 ? -half : half, i < 2 ? front : rear), [vx, vz] = this.speedAt(wx, wz), along = vx * this.s + vz * this.c, across = vx * this.c - vz * this.s;
      const speed = Math.hypot(vx, vz), most = grip * load, stopped = this.locked[i]! || t > Math.min(this.brakes, this.hit + this.shock);
      let fa: number, fs: number;
      if (stopped) { const k = most / Math.max(speed, .12); fa = -along * k; fs = -across * k; } else {
        // A rolling tyre holds the car sideways and hardly ahead; a car that was hit drags its stalled engine along.
        fs = -most * Math.max(-1, Math.min(1, across / (.09 * Math.abs(along) + .12)));
        fa = -Math.max(-1, Math.min(1, along / .12)) * load * (this.hit < t ? DRAG : .012);
      }
      this.push(wx, wz, fa * this.s + fs * this.c, fa * this.c - fs * this.s);
    }
  }
  step(): void {
    const { mass, half } = this.car.body, ax = this.fx / mass, az = this.fz / mass, along = ax * this.s + az * this.c, across = ax * this.c - az * this.s;
    this.vx += ax * DT; this.vz += az * DT; this.w += this.turn / this.spin * DT;
    const a = this.w * DT, size = 1 / Math.sqrt(1 + a * a), c = (this.c - this.s * a) * size, s = (this.s + this.c * a) * size;
    this.x += this.vx * DT; this.z += this.vz * DT; this.c = c; this.s = s; this.heading += a;
    // The body on its springs: the nose dips when it slows, the roof leans out when it is thrown aside.
    this.dipRate += (-Math.max(-60, along) * .3 - this.dip * 118 - this.dipRate * 7) * DT; this.dip += this.dipRate * DT;
    this.leanRate += (across * (.3 / half) - this.lean * 105 - this.leanRate * 6.5) * DT; this.lean += this.leanRate * DT;
    this.fx = this.fz = this.turn = 0;
  }
  get still(): boolean { return this.vx * this.vx + this.vz * this.vz < 4e-4 && Math.abs(this.w) < .01 && Math.abs(this.dip) + Math.abs(this.lean) < .004 && Math.abs(this.dipRate) + Math.abs(this.leanRate) < .02; }
}

const between5 = (ring: Outline, at: number, field: number): number => { const k = Math.floor(at) % CAR_STATIONS, t = at - Math.floor(at); return ring[k * 5 + field]! * (1 - t) + ring[(k + 1) % CAR_STATIONS * 5 + field]! * t; };
const spot = { at: 0, deep: 0 };

/** One contact: `a` is hit at `at` over `wide` metres, `over` deeper than its sheet stands, pushed along (nx, nz) by `b` or by a thing that never moves. */
function contact(a: Body, at: number, over: number, wide: number, flat: number, high: number, wx: number, wz: number, nx: number, nz: number, t: number, b?: Body, bAt = 0, grip = RUB): void {
  const strong = a.strength(at, crushAt(a.crush, at)), other = b ? b.strength(bAt, crushAt(b.crush, bAt)) : Infinity, beyond = over - SPRING;
  if (beyond > 0) {
    // The softer sheet takes the larger part of what the spring of both does not.
    const share = b ? other / (strong + other) : 1;
    a.give(at, crushAt(a.crush, at) + beyond * share, flat, high, nx, nz);
    b?.give(bAt, crushAt(b.crush, bAt) + beyond * (1 - share), flat, high, -nx, -nz);
  }
  const [ax, az] = a.speedAt(wx, wz), [bx, bz] = b ? b.speedAt(wx, wz) : [0, 0], rx = ax - bx, rz = az - bz, closing = -(rx * nx + rz * nz);
  const force = Math.min(strong, other) * wide * Math.min(1, over / SPRING) * (closing > 0 ? 1 : BACK);
  const sx = rx + nx * closing, sz = rz + nz * closing, slip = Math.hypot(sx, sz), rub = force * grip / Math.max(slip, .3), fx = nx * force - sx * rub, fz = nz * force - sz * rub;
  a.push(wx, wz, fx, fz); b?.push(wx, wz, -fx, -fz);
  a.hit = Math.min(a.hit, t); if (b) b.hit = Math.min(b.hit, t);
}

/** How deep a point of the car lies behind its outline against the way (inX, inZ), and into `spot.at` where that crosses it. */
function depthAlong(ring: Outline, x: number, z: number, [inX, inZ]: readonly [number, number]): number {
  let deep = -Infinity;
  for (let k = 0; k < CAR_STATIONS; k++) {
    const o = k * 5, p = (k + 1) % CAR_STATIONS * 5, ax = ring[o]! - x, az = ring[o + 1]! - z, dx = ring[p]! - ring[o]!, dz = ring[p + 1]! - ring[o + 1]!, cross = dz * inX - dx * inZ;
    if (cross === 0) continue;
    const along = (dx * az - dz * ax) / cross, t = (inZ * ax - inX * az) / cross;
    if (t >= 0 && t < 1 && along > deep) { deep = along; spot.at = k + t; }
  }
  return deep;
}

function meetThing(a: Body, thing: CrashThing, t: number): void {
  if ("radius" in thing) {
    const [x, z] = a.into(thing.at[0], thing.at[1]), held = a.pockets.get(thing);
    if (held) spot.deep = depthAlong(a.ring, x, z, held); else carPlaceOf(a.ring, x, z, spot);
    const { at, deep } = spot, now = crushAt(a.crush, at), over = deep + thing.radius - now;
    if (over <= 0) { if (over < -.25) a.pockets.delete(thing); return; }
    // It stays in the pocket it makes: the side it came in by counts, also when it is nearer to another one by now.
    const [inX, inZ] = held ?? [between5(a.ring, at, 2), between5(a.ring, at, 3)], nx = inX * a.c + inZ * a.s, nz = -inX * a.s + inZ * a.c;
    if (!held) a.pockets.set(thing, [inX, inZ]);
    contact(a, at, over, 2 * thing.radius + now / SLOPE * .9, thing.radius * .8, 3, thing.at[0] + nx * thing.radius, thing.at[1] + nz * thing.radius, nx, nz, t, undefined, 0, RUB + Math.min(1.1, now * 3));
    return;
  }
  const c = Math.cos(thing.heading), s = Math.sin(thing.heading), [hx, hz] = thing.half;
  for (let k = 0; k < CAR_STATIONS; k++) {
    const o = k * 5, inX = a.ring[o + 2]!, inZ = a.ring[o + 3]!, [wx, wz] = a.out(a.ring[o]! + inX * a.crush[k]!, a.ring[o + 1]! + inZ * a.crush[k]!);
    const dx = wx - thing.at[0], dz = wz - thing.at[1], x = dx * c - dz * s, z = dx * s + dz * c, sx = hx - Math.abs(x), sz = hz - Math.abs(z);
    if (sx <= 0 || sz <= 0) continue;
    const byX = sx < sz, lx = byX ? Math.sign(x) : 0, lz = byX ? 0 : Math.sign(z), nx = lx * c + lz * s, nz = -lx * s + lz * c;
    const facing = (inX * a.c + inZ * a.s) * nx + (-inX * a.s + inZ * a.c) * nz;
    if (facing > .12) contact(a, k, Math.min(sx, sz) / Math.max(facing, .4), a.ring[4]!, 0, 3, wx, wz, nx, nz, t);
  }
}

function meetCar(a: Body, b: Body, t: number): void {
  const reach = a.car.body.nose - a.car.body.tail + b.car.body.nose - b.car.body.tail;
  if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 > reach * reach / 4) return;
  for (let k = 0; k < CAR_STATIONS; k++) {
    const o = k * 5, inX = a.ring[o + 2]!, inZ = a.ring[o + 3]!, [wx, wz] = a.out(a.ring[o]! + inX * a.crush[k]!, a.ring[o + 1]! + inZ * a.crush[k]!), [x, z] = b.into(wx, wz);
    if (Math.abs(x) > b.car.body.half || z > b.car.body.nose || z < b.car.body.tail) continue;
    carPlaceOf(b.ring, x, z, spot);
    const { at, deep } = spot, over = deep - crushAt(b.crush, at);
    if (over <= 0) continue;
    // Out of the other car where it was entered, and against the way this sheet looks.
    const ox = -between5(b.ring, at, 2), oz = -between5(b.ring, at, 3), bx = ox * b.c + oz * b.s, bz = -ox * b.s + oz * b.c, ax = inX * a.c + inZ * a.s, az = -inX * a.s + inZ * a.c;
    const facing = ax * bx + az * bz;
    if (facing < .12) continue;
    const l = Math.hypot(ax + bx, az + bz);
    // Both cars bring their stations to the same place: each counts for half of it. Bent sheet hooks into bent sheet.
    contact(a, k, over / Math.max(facing, .4), a.ring[4]! / 2, 0, .92, wx, wz, (ax + bx) / l, (az + bz) / l, t, b, at, RUB + Math.min(HOOK, Math.min(a.crush[k]!, crushAt(b.crush, at)) * 6));
  }
}

// Where a part that can break sits on the outline (x, z as shares of half the width and of nose or tail), and the dent it stands.
const PARTS: readonly (readonly [CarBreak, number, number, number])[] = [
  ["headlight-left", .72, .97, .07], ["headlight-right", -.72, .97, .07], ["taillight-left", .9, -.97, .07], ["taillight-right", -.9, -.97, .07],
  ["windscreen", 0, 1, .42], ["rear-window", 0, -1, .30], ["side-window-left", 1, .05, .16], ["side-window-right", -1, .05, .16], ["mirror-left", 1, .32, .06], ["mirror-right", -1, .32, .06],
];
function broken({ ring, crush, high, car: { body } }: Body): CarBreak[] {
  return PARTS.filter(([part, x, z, stands]) => {
    carPlaceOf(ring, x * body.half, z * (z > 0 ? body.nose : -body.tail), spot);
    let most = 0;
    const wide = part === "windscreen" || part === "rear-window" ? 6 : part.startsWith("side") ? 7 : 1;
    for (let k = -wide; k <= wide; k++) { const n = (Math.round(spot.at) + k + CAR_STATIONS) % CAR_STATIONS; most = Math.max(most, crush[n]! * (part.includes("window") && !part.startsWith("rear") && high[n]! < 1.2 ? .8 : 1)); }
    return most > stands;
  }).map(([part]) => part);
}

/** How much of the last dent is there at each sample, up to the first with all of it. */
function growth({ grown, crush }: Body): number[] {
  const all = crush.reduce((sum, c) => sum + c * c, 0) || 1, shares = grown.map((then) => then.reduce((sum, c, k) => sum + c * crush[k]!, 0) / all);
  return shares.slice(0, shares.findIndex((share) => share >= 1) + 1);
}

// The belt holds a chest like a spring once it is taut, the back of the seat harder: how fast each swings (1/s), and the
// farthest it lets one go: ahead, back into the seat, and to the side (m).
const BELT = 27, SEAT = 50, DAMP = .32, THROWN = [.24, .05, .13] as const;
function thrown(track: readonly number[]): Float32Array {
  const n = track.length / 5, out = new Float32Array(n * 2), at = (i: number, k: number): number => track[Math.max(0, Math.min(n - 1, i)) * 5 + k]!, state = [0, 0, 0, 0], fine = 8, dt = CRASH_STEP / fine;
  const pull = (i: number, k: number): number => (at(i + 1, k) - 2 * at(i, k) + at(i - 1, k)) / CRASH_STEP ** 2;
  for (let i = 0; i < n - 1; i++) {
    const c = Math.cos(at(i, 2)), s = Math.sin(at(i, 2)), ax = pull(i, 0), az = pull(i, 1), felt = i ? [-(ax * s + az * c), -(ax * c - az * s)] : [0, 0];
    for (let q = 0; q < fine; q++) for (const k of [0, 1]) {
      const x = state[k]!, v = state[k + 2]!, w = k || x > 0 ? BELT : SEAT, most = k ? THROWN[2] : x > 0 ? THROWN[0] : THROWN[1], next = v + (felt[k]! - w * w * x - 2 * DAMP * w * v) * dt, to = x + next * dt;
      state[k] = Math.max(-most, Math.min(most, to)); state[k + 2] = Math.abs(to) > most ? 0 : next;
    }
    out[i * 2 + 2] = state[0]!; out[i * 2 + 3] = state[1]!;
  }
  return out;
}

/** Works a crash out to its end. */
export function crash({ cars, things = [], seed, wet = false }: CrashInput): Crash {
  const vary = random(seed), bodies = cars.map((car) => new Body(car, vary)), grip = (wet ? .48 : .74) * (.97 + vary() * .06), after = bodies.map(() => .9 + vary() * 1.4), shake = bodies.map(() => Math.floor(vary() * 1e6));
  let samples = 0, contactAt = Infinity, rest = 0;
  for (let n = 0; n * DT < LONGEST; n++) {
    const t = n * DT;
    if (n % EVERY === 0) {
      for (const b of bodies) {
        const [x, z] = b.out(0, 0);
        b.track.push(x, z, b.heading, b.dip, b.lean);
        if (b.hit < Infinity) b.grown.push(b.crush.slice());
      }
      samples++;
      rest = t;
      // A car nobody hit yet rolls on; the crash ends when all that were hit stand still.
      if (contactAt < Infinity && t > contactAt + .6 && bodies.every((b) => b.still || b.hit === Infinity && b.brakes === Infinity && b.car.speed === 0)) break;
    }
    for (const [i, a] of bodies.entries()) {
      a.tyres(t, grip);
      for (const thing of things) meetThing(a, thing, t);
      for (const [j, b] of bodies.entries()) if (i !== j) meetCar(a, b, t);
    }
    for (const b of bodies) {
      b.step();
      if (b.hit < Infinity && contactAt === Infinity) contactAt = b.hit;
      if (b.changed) for (let i = (b.changed = false, 0); i < 4; i++) {
        // A wheel stands when the sheet around it reaches it.
        carPlaceOf(b.ring, (i % 2 ? -1 : 1) * b.car.body.half * .98, b.car.body.axles[i < 2 ? 0 : 1], spot);
        const { axles: [front, rear], nose, tail, half } = b.car.body, ahead = i < 2 ? nose - front : rear - tail;
        if (crushAt(b.crush, spot.at) > .16) b.locked[i] = true;
        carPlaceOf(b.ring, (i % 2 ? -1 : 1) * half * .75, i < 2 ? nose : tail, spot);
        if (crushAt(b.crush, spot.at) > (ahead - .30) * (i % 2 ? b.uneven : 2 - b.uneven)) b.locked[i] = true;
      }
    }
  }
  return { step: CRASH_STEP, samples, contact: contactAt, rest, cars: bodies.map((b, i) => ({ track: Float32Array.from(b.track), hit: b.hit, hazards: b.hit + after[i]!, growth: growth(b), jerk: thrown(b.track),
    wreck: { crush: Float32Array.from(b.crush), way: Float32Array.from(b.way), high: Float32Array.from(b.high), broken: broken(b), seed: shake[i]! } })) };
}
