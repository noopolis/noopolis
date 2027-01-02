// Offline check for right-hand holds. Runtime only needs the baked sample.
// Parent-local deltas are in the hand's bind axes, proximal joint first.
import { Quaternion, Vector3 } from "three";

const bend = [
  [.28655, .47700, .83088], [.25636, .44626, .85740], [.17992, .36643, .91289],
  [.15385, .33860, .92827], [.19323, -.91298, -.35936],
];
const spread = [-.75512, .64620, -.11056];
const thumbBase = [
  [.18677, -.84875, -.49471], [.98074, .19041, .04359], [.05721, -.49332, .86796],
];

// Joint limits measured in this bind pose.
// Order: 12 finger bends, two thumb bends, thumb base in three axes, four spreads.
const low = [-5.044, -15.796, 0, -7.817, 0, -7.450, 0, -3.705, -1.804, -1.232, -18.319, -4.912,
  -1.272, -5.967, -23.485, -11.446, -9.549, -31.338, -28.857, -36.655, -23.718];
const high = [59.761, 89.735, 51.964, 85.861, 76.957, 75.640, 84.824, 89.554, 63.136, 83.867, 83.757, 82.730,
  24.924, 41.244, 18.502, 27.918, 12.026, 22.651, 2.363, 2.318, 18.186];

function rotationVector(q: readonly number[]): Vector3 {
  if (q.length !== 4 || !q.every(Number.isFinite) || Math.abs(Math.hypot(...q) - 1) > .001) {
    throw new Error("Expected a unit xyzw quaternion");
  }
  const { x, y, z, w } = new Quaternion().fromArray(q).normalize();
  const axis = new Vector3(x, y, z);
  const magnitude = 2 * Math.atan2(axis.length(), Math.abs(w)) * 180 / Math.PI;
  return axis.normalize().multiplyScalar(w < 0 ? -magnitude : magnitude);
}

export function gripAngles(fingers: readonly (readonly number[])[]): number[] {
  if (fingers.length !== 15) throw new Error("Expected three links for each of five fingers");
  const turns = fingers.map(rotationVector);
  const project = (i: number, axis: number[]) => turns[i]!.dot(new Vector3().fromArray(axis).normalize());
  return [
    ...turns.flatMap((_, i) => i === 12 ? [] : [project(i, bend[Math.floor(i / 3)]!)]),
    ...thumbBase.map(axis => project(12, axis)),
    ...[0, 3, 6, 9].map(i => project(i, spread)),
  ];
}

export interface ThumbWeb {
  /** Minimum triangle area divided by its own bind area, after matching hand scale. */
  areaRatio: number;
  /** Largest increase in angle between adjacent face normals, in degrees. */
  extraFold: number;
  /** Largest angle between adjacent face normals, in degrees. */
  fold: number;
}

export function checkAngles(fingers: readonly (readonly number[])[]): void {
  // Allow for rounding the empirical limits and projection axes.
  const failed = gripAngles(fingers).findIndex((a, i) => a < low[i]! - .002 || a > high[i]! + .002);
  if (failed >= 0) throw new Error("Grip exceeds recorded joint range at channel " + failed);
}

export function checkGrip(fingers: readonly (readonly number[])[], web: ThumbWeb, level: "near" | "light"): void {
  checkAngles(fingers);
  const [area, extra, fold] = level === "near" ? [.489, 43.832, 53.803] as const : [.506, 35.21, 59.389] as const;
  if (![web.areaRatio, web.extraFold, web.fold].every(Number.isFinite) ||
      web.areaRatio < area || web.extraFold > extra || web.fold > fold) {
    throw new Error("Thumb web exceeds recorded compression or fold");
  }
}

/** In millimetres. Measure the drawn ring and sleeve, not just the IK endpoint.
 * Project each section onto the plane normal to the posed forearm, then fit
 * its circle by least squares. This also handles a slightly tilted cuff. */
export function checkCuff(elbow: Vector3, wrist: Vector3, sleeve: Vector3[], ring: Vector3[]): number {
  const axis = wrist.clone().sub(elbow).normalize();
  const x = new Vector3(Math.abs(axis.y) < .9 ? 0 : 1, Math.abs(axis.y) < .9 ? 1 : 0, 0).cross(axis).normalize();
  const y = axis.clone().cross(x);
  function centre(points: Vector3[]) {
    const offsets = points.map(p => p.clone().sub(wrist));
    const average = offsets.reduce((a, v) => a.add(v), new Vector3()).divideScalar(points.length);
    let xx = 0, xy = 0, yy = 0, xr = 0, yr = 0;
    for (const p of offsets) {
      p.sub(average);
      const u = p.dot(x), v = p.dot(y), r = (u * u + v * v) / 2;
      xx += u * u;
      xy += u * v;
      yy += v * v;
      xr += u * r;
      yr += v * r;
    }
    const determinant = xx * yy - xy * xy;
    if (!(determinant > 1e-8)) throw new Error("Cannot measure cuff section");
    return new Vector3(average.dot(x) + (xr * yy - yr * xy) / determinant,
      average.dot(y) + (yr * xx - xr * xy) / determinant, 0);
  }
  const a = centre(sleeve), b = centre(ring);
  const error = Math.max(a.length(), b.length(), a.distanceTo(b));
  if (!(error <= 6)) throw new Error("Wrist or hand ring exceeds 6 mm cuff clearance");
  return error;
}
