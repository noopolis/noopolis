// What the sellers outside the Amphitheatre have on their boards and carts, in the shapes of the town's own shops: wine
// amphorae and jugs, the round loaf scored in eight that was found in the ovens, woven baskets of fruit, cushions, sacks.
// Everything stands at a point in metres, `y` its foot, in the frame of whatever carries it.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { lathe } from "./city-landmark-kit.ts";
import type { Point3 } from "./street-path-types.ts";

/** A place to put goods: the solids, and how many of their units a metre is. */
export interface Shelf { readonly m: CitySolids; readonly unit: number }
type Profile = readonly (readonly [radius: number, height: number])[];
const turned = ({ m, unit }: Shelf, x: number, y: number, z: number, profile: Profile, sides: number, paint: string): void => {
  lathe(m, x * unit, z * unit, profile.map(([r, h]) => [r * unit, (y + h) * unit]), sides, paint, 0.2);
};

/** A round bar through points: a handle, a strap, a rein. */
export function bar({ m, unit }: Shelf, points: readonly Point3[], r: number, paint: string): void {
  const ring = (i: number): Point3[] => {
    const a = points[Math.max(0, i - 1)]!, b = points[Math.min(points.length - 1, i + 1)]!, p = points[i]!, dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = Math.hypot(dx, dz) || 1, len = Math.hypot(dx, dy, dz) || 1;
    const side: Point3 = flat > 1e-3 ? [-dz / flat, 0, dx / flat] : [1, 0, 0], up: Point3 = [(side[1] * dz - side[2] * dy) / len, (side[2] * dx - side[0] * dz) / len, (side[0] * dy - side[1] * dx) / len];
    return [0, 1, 2, 3].map((k) => { const c = Math.cos(k * Math.PI / 2) * r, s = Math.sin(k * Math.PI / 2) * r; return [(p[0] + side[0] * c + up[0] * s) * unit, (p[1] + side[1] * c + up[1] * s) * unit, (p[2] + side[2] * c + up[2] * s) * unit]; });
  };
  for (let i = 1; i < points.length; i++) { const a = ring(i - 1), b = ring(i); for (let k = 0; k < 4; k++) m.face([a[k]!, a[(k + 1) % 4]!, b[(k + 1) % 4]!, b[k]!], paint, 0.82 + 0.06 * k); }
}

const CLAY = ["#b56b45", "#a86040", "#c07a50"] as const, DARK = "#3e261c";
const handles = (shelf: Shelf, x: number, y: number, z: number, low: number, high: number, r: number, neck: number, sides: readonly number[], paint: string): void => {
  for (const s of sides) bar(shelf, [[x, y + low, z + s * r], [x, y + (low + high) / 2, z + s * (r + 0.035)], [x, y + high, z + s * (neck + 0.045)], [x, y + high + 0.012, z + s * neck]], 0.013, paint);
};
/** A wine amphora a metre high on its spike, two handles from shoulder to lip. */
export function amphora(shelf: Shelf, x: number, y: number, z: number, i = 0): void {
  const paint = CLAY[i % 3]!;
  turned(shelf, x, y, z, [[0.02, 0], [0.035, 0.08], [0.1, 0.2], [0.145, 0.42], [0.15, 0.58], [0.12, 0.68], [0.055, 0.75], [0.05, 0.93], [0.068, 0.95], [0.068, 0.98], [0.04, 0.98], [0, 0.96]], 12, paint);
  handles(shelf, x, y, z, 0.69, 0.92, 0.1, 0.05, [-1, 1], paint);
}
/** A table jug with one handle. */
export function jug(shelf: Shelf, x: number, y: number, z: number, i = 0): void {
  const paint = CLAY[(i + 1) % 3]!, size = i % 2 ? 0.85 : 1, r = (n: number): number => n * size;
  turned(shelf, x, y, z, ([[0, 0], [0.05, 0], [0.095, 0.09], [0.098, 0.14], [0.06, 0.21], [0.038, 0.25], [0.04, 0.29], [0.055, 0.32]] as const).map(([a, b]) => [r(a), r(b)]), 12, paint);
  turned(shelf, x, y, z, [[r(0.05), r(0.317)], [0, r(0.31)]], 12, DARK);
  handles(shelf, x, y, z, r(0.16), r(0.29), r(0.09), r(0.04), [i % 2 ? 1 : -1], paint);
}
/** The round loaf of the town, tied at the waist and scored into eight. */
export function loaf(shelf: Shelf, x: number, y: number, z: number, i = 0): void {
  const paint = ["#b07c42", "#9c6a36", "#bb8a4e"][i % 3]!, { m, unit } = shelf;
  turned(shelf, x, y, z, [[0.085, 0], [0.112, 0.02], [0.106, 0.036], [0.108, 0.048], [0.085, 0.075], [0.04, 0.088], [0, 0.082]], 16, paint);
  for (let k = 0; k < 8; k++) {
    const a = i * 0.4 + (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a), at = (r: number, h: number, w: number): Point3 => [(x + c * r - s * w) * unit, (y + h) * unit, (z + s * r + c * w) * unit];
    m.face([at(0.012, 0.0885, -0.004), at(0.045, 0.0885, -0.005), at(0.045, 0.0885, 0.005), at(0.012, 0.0885, 0.004)], "#6f4722", 0.9);
    m.face([at(0.045, 0.0885, -0.005), at(0.092, 0.0725, -0.005), at(0.092, 0.0725, 0.005), at(0.045, 0.0885, 0.005)], "#6f4722", 0.9);
  }
}
/** A woven basket, its bands light and dark in turn. `r` is the radius of its rim, metres. */
export function basket(shelf: Shelf, x: number, y: number, z: number, r: number, high: number): void {
  const bands = 6;
  for (let k = 0; k < bands; k++) {
    const at = (t: number): number => r * (0.72 + 0.28 * t), low = k / bands, up = (k + 1) / bands;
    turned(shelf, x, y, z, [[at(low), high * low], [at(low) + 0.012, high * (low + 0.5 / bands)], [at(up), high * up]], 14, k % 2 ? "#a5824f" : "#8d6b3f");
  }
  turned(shelf, x, y, z, [[r, high], [r + 0.016, high + 0.012], [r - 0.012, high + 0.022], [r - 0.03, high - 0.02], [0, high - 0.03]], 14, "#7a5a34");
}
/** Fruit heaped in a basket: figs, pears or apples. */
export function heap(shelf: Shelf, x: number, y: number, z: number, r: number, kind: number): void {
  const paints = [["#5f2f45", "#74404f", "#4d2a3c"], ["#94a04a", "#a9ad58", "#7f8d3c"], ["#b5472f", "#c46a35", "#a33a2c"]][kind % 3]!, size = 0.036;
  [[1, 0], [6, r * 0.42], [11, r * 0.78]].forEach(([n = 1, ring = 0], layer) => {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + layer, h = 0.05 * (2 - layer) * 0.7;
      turned(shelf, x + ring * Math.cos(a), y + h, z + ring * Math.sin(a), [[0, -size], [size * 0.8, -size * 0.55], [size, 0], [size * 0.75, size * 0.65], [0, size]], 7, paints[(k + layer) % 3]!);
    }
  });
}
/** A soft square cushion, thick in the middle and drawn in at the corners. */
export function cushion({ m, unit }: Shelf, x: number, y: number, z: number, w: number, thick: number, paint: string): void {
  const n = 6, at = (i: number, k: number, up: number): Point3 => {
    const a = (i / n) * 2 - 1, b = (k / n) * 2 - 1, full = Math.sqrt(Math.max(0, (1 - a ** 4) * (1 - b ** 4)));
    return [(x + (a * w * (1 - 0.06 * (1 - b * b))) / 2) * unit, (y + thick / 2 + (up * full * thick) / 2) * unit, (z + (b * w * (1 - 0.06 * (1 - a * a))) / 2) * unit];
  };
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) for (const up of [1, -1]) m.face([at(i, k, up), at(i + 1, k, up), at(i + 1, k + 1, up), at(i, k + 1, up)], paint, up > 0 ? 0.92 + 0.03 * ((i + k) % 2) : 0.7);
}
/** A filled sack, tied at the neck. */
export function sack(shelf: Shelf, x: number, y: number, z: number, i = 0): void {
  turned(shelf, x, y, z, [[0.15, 0], [0.19, 0.06], [0.2, 0.2], [0.16, 0.34], [0.07, 0.42], [0.035, 0.44], [0.07, 0.49], [0, 0.5]], 11, ["#c2b08a", "#b3a07a", "#cbbb98"][i % 3]!);
}
