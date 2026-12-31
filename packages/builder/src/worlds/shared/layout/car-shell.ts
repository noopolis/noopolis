// The outline of a car seen from above and how its sheets give way: a ring of stations around the body, each pushed in
// for good by what hit it (car-crash.ts), and how deep each face of the car is pushed in. Metres in the car's own frame:
// x to its left, y up, z ahead. Pure and free of three.js: the same dents in every look and replay.

/** A car's body from above: half its width, how far nose and tail reach, its mass (kg) and its axles. */
export interface CarBody { readonly half: number; readonly nose: number; readonly tail: number; readonly mass: number; readonly axles: readonly [front: number, rear: number]; readonly track: number }

export const CAR_STATIONS = 96;
/** Stations, five numbers each: place (x, z), the way into the car (x, z) and how much of the outline is its own. */
export type Outline = Float64Array;
const outlines = new WeakMap<CarBody, Outline>();

/** The ring of a body, from the middle of the nose round by the left side. */
export function carOutline(body: CarBody): Outline {
  const known = outlines.get(body);
  if (known) return known;
  const middle = (body.nose + body.tail) / 2, long = (body.nose - body.tail) / 2, fine = 2400, x = new Float64Array(fine + 1), z = new Float64Array(fine + 1), way = new Float64Array(fine + 1);
  // Flat sides and a softly bowed nose and tail, with round corners.
  for (let i = 0; i <= fine; i++) {
    const a = i / fine * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), far = 1 / Math.sqrt(Math.sqrt(Math.sqrt((s / body.half) ** 8 + (c / long) ** 8)));
    x[i] = s * far; z[i] = middle + c * far;
    z[i]! -= Math.sign(c) * .05 * (x[i]! / body.half) ** 2 * Math.abs(c);
    if (i) way[i] = way[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, z[i]! - z[i - 1]!);
  }
  const ring = new Float64Array(CAR_STATIONS * 5), step = way[fine]! / CAR_STATIONS;
  for (let k = 0, i = 0; k < CAR_STATIONS; k++) {
    while (way[i + 1]! < k * step) i++;
    const t = (k * step - way[i]!) / Math.max(1e-9, way[i + 1]! - way[i]!), dx = x[i + 1]! - x[i]!, dz = z[i + 1]! - z[i]!, l = Math.hypot(dx, dz) || 1;
    ring.set([x[i]! + dx * t, z[i]! + dz * t, -dz / l * -1, -dx / l, step], k * 5);
    // The way in: a quarter turn from the way round.
    const inX = dz / l, inZ = -dx / l, sign = inX * -x[i]! + inZ * (middle - z[i]!) < 0 ? -1 : 1;
    ring[k * 5 + 2] = inX * sign; ring[k * 5 + 3] = inZ * sign;
  }
  outlines.set(body, ring);
  return ring;
}

/** Where a point lies against the ring: the station it is nearest to (with its share toward the next) and how far in. */
export function carPlaceOf(ring: Outline, x: number, z: number, out: { at: number; deep: number }): void {
  let best = Infinity, at = 0, deep = 0;
  for (let k = 0; k < CAR_STATIONS; k++) {
    const o = k * 5, p = (k + 1) % CAR_STATIONS * 5, ax = ring[o]!, az = ring[o + 1]!, dx = ring[p]! - ax, dz = ring[p + 1]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), qx = x - ax - dx * t, qz = z - az - dz * t, d = qx * qx + qz * qz;
    if (d < best) { best = d; at = k + t; deep = qx * ring[o + 2]! + qz * ring[o + 3]!; }
  }
  out.at = at; out.deep = deep < 0 ? -Math.sqrt(best) : Math.sqrt(best);
}

/** What a blow left on a car: how far each station is pushed in (m), which way (x, z in the car's frame), up to which
 * height, and which breakable parts broke. */
export interface CarWreck { readonly crush: Float32Array; readonly way: Float32Array; readonly high: Float32Array; readonly broken: readonly CarBreak[]; readonly seed: number }
export type CarBreak = "headlight-left" | "headlight-right" | "taillight-left" | "taillight-right" | "windscreen" | "rear-window" | "side-window-left" | "side-window-right" | "mirror-left" | "mirror-right";

/** A value between two stations. */
export const crushAt = (values: ArrayLike<number>, at: number): number => {
  const k = Math.floor(at) % CAR_STATIONS, t = at - Math.floor(at);
  return values[k]! * (1 - t) + values[(k + 1) % CAR_STATIONS]! * t;
};

/** A face of the car as the push sees it: how far it is pushed in along its width, and up to which height. */
export interface Face { readonly surface: Float64Array; readonly push: Float64Array; readonly high: Float64Array; readonly most: number }
const STEPS = 48;

/** The face of a wreck seen along x (`wide` 1) or z (0) from the side of `sign`, from `low` to `up` across. */
export function carFace(ring: Outline, { crush, way, high }: CarWreck, wide: 0 | 1, sign: 1 | -1, low: number, up: number): Face {
  const surface = new Float64Array(STEPS + 1), push = new Float64Array(STEPS + 1), top = new Float64Array(STEPS + 1), deep = 1 - wide;
  for (let i = 0; i <= STEPS; i++) {
    const u = low + (up - low) * i / STEPS;
    let seen = -Infinity;
    for (let k = 0; k < CAR_STATIONS; k++) {
      const n = (k + 1) % CAR_STATIONS, a = ring[k * 5 + wide]!, b = ring[n * 5 + wide]!;
      if (a === b || (u - a) * (u - b) > 0) continue;
      const t = (u - a) / (b - a), at = (ring[k * 5 + deep]! * (1 - t) + ring[n * 5 + deep]! * t) * sign;
      if (at <= seen) continue;
      seen = at;
      // The crush is measured along a station's own way in; the push went along its own, this much of it into this face.
      const part = (q: number): number => Math.max(0, -way[q * 2 + deep]! * sign) * crush[q]! * Math.max(0, ring[q * 5 + 2]! * way[q * 2]! + ring[q * 5 + 3]! * way[q * 2 + 1]!);
      push[i] = part(k) * (1 - t) + part(n) * t; top[i] = Math.max(high[k]!, high[n]!);
    }
    surface[i] = Number.isFinite(seen) ? seen : 0;
  }
  return { surface, push, high: top, most: Math.max(...push) };
}
/** A value of a face at a share of its width. */
export const acrossFace = (values: Float64Array, t: number): number => { const at = Math.max(0, Math.min(STEPS - 1e-6, t * STEPS)), k = Math.floor(at); return values[k]! + (values[k + 1]! - values[k]!) * (at - k); };
