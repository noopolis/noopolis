// The light of the finished flat (flat-light.ts) at one place, for a head: the same formula as its shader, read here from
// the same field. Without that field a head takes the light of an ordinary room (light.ts).
import type { DataTexture, IUniform, Vector3, Vector4 } from "three";
import { halfWindow, lintel, sill } from "../flat-light.ts";
import type { Triple } from "./file.ts";

export interface HomeSpot {
  /** How much a body here that faces `N` is brightened. */
  gain(N: ArrayLike<number>): Triple;
  /** Toward the main light in the world, how far it is in metres, and whether it is a lamp. */
  way: Triple; metres: number; lamp: boolean;
}
/** How high a pendant hangs under the ceiling, in metres. */
const PENDANT = .4;
const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const each = (f: (i: number) => number): Triple => [f(0), f(1), f(2)];
const unit = (v: Triple): Triple => { const l = Math.hypot(...v) || 1; return each((i) => v[i]! / l); };

export function homeSpot(u: Readonly<Record<string, IUniform>>, P: ArrayLike<number>): HomeSpot | undefined {
  const image = (u["homeField"]?.value as DataTexture | null | undefined)?.image, data = image?.data;
  if (!data) return;
  const at = <T>(name: string): T => u[name]!.value as T, base = at<Vector3>("homeBase"), { x: ax, y: az, z: metre } = at<Vector3>("homeAxis"), bounds = at<Vector4>("homeBounds");
  const sun = at<ArrayLike<number>>("sunDir"), day = 1 - clamp(at<number>("nightGlow")), lit = at<number>("homeLamps");
  const plan = (x: number, z: number): [number, number] => [x * ax + z * az, z * ax - x * az];
  const [px, pz] = plan((P[0]! - base.x) * metre, (P[2]! - base.z) * metre), height = (P[1]! - base.y) * metre;
  // The card reads between the dots of the field in the same way.
  const field = (x: number, z: number): number[] => {
    const s = clamp((x - bounds.x) * bounds.z * image.width - .5, 0, image.width - 1), t = clamp((z - bounds.y) * bounds.w * image.height - .5, 0, image.height - 1), i = Math.floor(s), j = Math.floor(t);
    return [0, 1, 2, 3].map((k) => {
      const dot = (a: number, b: number): number => data[4 * (Math.min(j + b, image.height - 1) * image.width + Math.min(i + a, image.width - 1)) + k]! / 255;
      return (dot(0, 0) * (1 - s + i) + dot(1, 0) * (s - i)) * (1 - t + j) + (dot(0, 1) * (1 - s + i) + dot(1, 1) * (s - i)) * (t - j);
    });
  };
  const [fx = 0, fz = 0, open = 0, pool = 0] = field(px, pz), skyX = fx * 2 - 1, skyZ = fz * 2 - 1;
  const [sx, sz] = plan(sun[0]!, sun[2]!);
  let patch = 0;
  for (const w of at<Vector4[]>("homeGlass")) {
    const facing = -(w.z * sx + w.w * sz), dx = px - w.x, dz = pz - w.y, t = (dx * w.z + dz * w.w) / facing;
    if (facing <= .04 || t < 0 || t > 7) continue;
    const across = Math.abs((dx + t * sx) * w.w - (dz + t * sz) * w.z), h = height + t * sun[1]!, soft = .023 + .046 * t;
    patch = Math.max(patch, smooth(-soft, soft, Math.min(halfWindow - across, across - .022, h - sill, lintel - h)));
  }
  const beam = patch * smooth(.015, .16, sun[1]!) * smooth(.035, .22, open) * clamp(at<ArrayLike<number>>("sunGrade")[0]!);
  const gain = (N: ArrayLike<number>): Triple => {
    const [nx, nz] = plan(N[0]!, N[2]!), up = N[1]!, key = clamp(.65 + .37 * (nx * skyX + nz * skyZ) + .18 * up, .18, 1);
    const direct = beam * Math.max(0, N[0]! * sun[0]! + up * sun[1]! + N[2]! * sun[2]!), lamp = lit * 1.06 * pool ** .81 * (.91 + .14 * up);
    return each((i) => {
      const daylight = [.342, .312, .286][i]! * (.9 + .1 * up) + [.95, 1, 1.09][i]! * key * (.09 + 1.26 * open) + [.94, .775, .535][i]! * direct;
      const night = [.196, .187, .178][i]! + [.296, .29, .286][i]! * open * (.36 + .64 * key) + [1, .686, .398][i]! * lamp;
      return (night + (daylight - night) * day) * .89 + [.14, .129, .125][i]!; // as the body (flat-apparel.ts)
    });
  };
  const world = (x: number, y: number, z: number): Triple => unit([x * ax - z * az, y, x * az + z * ax]);
  if (day > .5 && beam > .3) return { gain, way: each((i) => sun[i]!), metres: 6, lamp: false };
  if (day > .5 || !lit) return { gain, way: world(skyX, .4, skyZ), metres: 2.4, lamp: false };
  // The pool of a pendant grows toward it, and its strength tells how far away it hangs.
  const step = .25, east = field(px + step, pz)[3]! - field(px - step, pz)[3]!, south = field(px, pz + step)[3]! - field(px, pz - step)[3]!, slope = Math.hypot(east, south) || 1;
  const far = Math.min(4, Math.sqrt(Math.max(0, 1 / Math.max(pool, .04) - 1) / .62)), above = Math.max(.5, at<number>("homeCeiling") - PENDANT - height);
  return { gain, way: world(east / slope * far, above, south / slope * far), metres: Math.hypot(far, above), lamp: true };
}
