// The carts that brought the goods to the Amphitheatre: a two-wheeled farm cart of wood with a mule between its shafts.
// The mule is the finished horse of the streets in a mule's coat; its harness is laid on the model's own outline.
// Attested: carts and draught mules in the reliefs and the stables of the town. Inferred: the form of the harness.
import { citySolids, type CitySolids, type Point } from "../../../shared/layout/index.ts";
import { asMesh, bodyModels, lookModel, paletteOf, type CityMesh, type LookModel } from "../../../shared/three/index.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { amphora, bar, basket, heap, sack, type Shelf } from "../layout/pompeii-amphitheatre-goods.ts";
import type { Point3 } from "../layout/street-path-types.ts";

/** Metres to the units of the animal models, which are drawn at the size of people. */
const k = 1 / (2.4 * PEOPLE_SCALE), WOOD = "#8a6a47", DARK = "#5f4630", LEATHER = "#5a3a24", BRONZE = "#a9824a";
const COATS = [[0.42, 0.33, 0.25], [0.5, 0.42, 0.34], [0.33, 0.27, 0.22], [0.46, 0.36, 0.26]] as const;
/** A mule has no white socks or blaze: its muzzle and legs are a shade of the coat. */
const PLAIN = ["#7d6650", "#94806a", "#645244", "#8a7053"].map((shade) => paletteOf([shade]));
/** A mule against the horse it is drawn with, and how far ahead of the axle's cart its middle stands, metres. */
const MULE = 0.9, AHEAD_M = 1.62;

export interface Mule { readonly mesh: CityMesh; readonly scale: number; readonly ink: readonly number[]; readonly palette: LookModel["palette"] }
/** The animal of cart `i`: its full model near by, a plain one further off. */
export function mule(i: number, near: boolean): Mule {
  const look = lookModel("horse", `amphitheatre.mule.${i}`)!;
  return { mesh: (near ? look.near[0] : undefined) ?? look.mid, scale: PEOPLE_SCALE * look.scale * MULE, ink: COATS[i % COATS.length]!, palette: PLAIN[i % PLAIN.length]! };
}
/** Where the mule stands, ahead of its cart, in map units. */
export const MULE_AHEAD = AHEAD_M / 2.4;

type XY = readonly [x: number, y: number];
/** The outline of a model where a plane across it cuts: `o` a point of the plane and `t` its direction in the side view.
 * Only what is within `reach` of `o` counts, so a cut through the neck leaves the legs alone. */
function outline(mesh: CityMesh, o: XY, t: XY, reach: number): Point3[] {
  const len = Math.hypot(...t), tx = t[0] / len, ty = t[1] / len, cut: XY[] = [], off = (p: Point): number => (p[0]! - o[0]) * -ty + (p[1]! - o[1]) * tx;
  for (const { points } of mesh.faces) points.forEach((p, i) => {
    const q = points[(i + 1) % points.length]!, a = off(p), b = off(q);
    if (a * b > 0 || a === b) return;
    const s = a / (a - b), x = p[0]! + (q[0]! - p[0]!) * s, y = p[1]! + (q[1]! - p[1]!) * s, along = (x - o[0]) * tx + (y - o[1]) * ty;
    if (Math.abs(along) <= reach) cut.push([along, p[2]! + (q[2]! - p[2]!) * s]);
  });
  // The convex hull: a strap lies over the hollows.
  cut.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const side = (points: readonly XY[]): XY[] => points.reduce<XY[]>((h, p) => {
    while (h.length > 1 && (h.at(-1)![0] - h.at(-2)![0]) * (p[1] - h.at(-2)![1]) - (h.at(-1)![1] - h.at(-2)![1]) * (p[0] - h.at(-2)![0]) <= 0) h.pop();
    return [...h, p];
  }, []);
  const hull = [...side(cut).slice(0, -1), ...side([...cut].reverse()).slice(0, -1)];
  return hull.map(([a, z]) => [o[0] + tx * a, o[1] + ty * a, z]);
}

/** Bridle, collar, girth, breast strap and reins, round the mule's own outline. */
function harness(m: CitySolids, shelf: Shelf, mesh: CityMesh, size: number): void {
  const put = ([x, y, z]: Point3): Point3 => [AHEAD_M * k + x * size, y * size, z * size], metres = (p: Point3): Point3 => { const [x, y, z] = put(p); return [x / k, y / k, z / k]; };
  const strap = (o: XY, t: XY, reach: number, wide: number, paint: string, keep: (p: Point3) => boolean = () => true): void => {
    const ring = outline(mesh, o, t, reach), n = ring.length;
    if (n < 3) return;
    const mid = ring.reduce<Point3>((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]), len = Math.hypot(...t), nx = (-t[1] / len) * wide, ny = (t[0] / len) * wide;
    const out = (p: Point3, s: number): Point3 => { const d = Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) || 1, g = 1 + 0.008 / d; return put([mid[0] + (p[0] - mid[0]) * g + nx * s, mid[1] + (p[1] - mid[1]) * g + ny * s, mid[2] + (p[2] - mid[2]) * g]); };
    ring.forEach((p, i) => { const q = ring[(i + 1) % n]!; if (keep(p) && keep(q)) m.face([out(p, -1), out(q, -1), out(q, 1), out(p, 1)], paint, 0.82 + 0.1 * Math.abs(p[1] - mid[1]) / 0.2); });
  };
  strap([0.12, 0.58], [0, 1], 0.24, 0.016, LEATHER);
  strap([0.29, 0.7], [0.14, -0.27], 0.2, 0.022, LEATHER);
  strap([0.2, 0.53], [1, 0], 0.24, 0.018, LEATHER, (p) => p[0] > 0.1);
  strap([0.6, 0.76], [0.83, 0.56], 0.1, 0.009, LEATHER);
  strap([0.5, 0.88], [0.83, 0.56], 0.11, 0.008, LEATHER);
  // A small pad on the withers carries the shafts and the rings the reins run through.
  const top = Math.max(...outline(mesh, [0.12, 0.6], [0, 1], 0.24).map((p) => p[1]));
  for (const side of [-1, 1]) {
    const bit = metres([0.615, 0.735, side * 0.045]), ring = metres([0.12, top + 0.02, side * 0.05]);
    bar(shelf, [bit, metres([0.535, 0.86, side * 0.07]), metres([0.45, 0.95, side * 0.04])], 0.009, LEATHER);
    bar(shelf, [bit, metres([0.42, 0.79, side * 0.13]), metres([0.24, 0.8, side * 0.11]), ring, [0.55, 1.22, side * 0.16], [0.12, 1.02, side * 0.2]], 0.008, LEATHER);
    bar(shelf, [ring, [ring[0], ring[1] + 0.05, ring[2]]], 0.014, BRONZE);
    // The shaft hangs in a loop from the pad.
    bar(shelf, [ring, metres([0.12, 0.62, side * 0.165]), [ring[0], 0.96, side * 0.4]], 0.014, LEATHER);
  }
}

/** The cart behind the mule, facing +x: bed and rails, wheels with wooden spokes, two shafts, and what is left of the load. */
function drawCart(m: CitySolids, load: number): void {
  const shelf: Shelf = { m, unit: k };
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, paint: string): void => { m.box(x * k, y * k, z * k, w * k, h * k, d * k, paint); };
  box(-0.75, 0.72, 0, 1.9, 0.07, 1.16, WOOD);
  for (const z of [-0.56, 0.56]) { box(-0.75, 0.95, z, 1.9, 0.12, 0.04, WOOD); box(-0.75, 1.15, z, 1.9, 0.1, 0.04, WOOD); for (const x of [-1.62, -0.75, 0.12]) box(x, 0.76, z, 0.06, 0.52, 0.06, DARK); }
  box(-1.68, 0.79, 0, 0.04, 0.4, 1.12, WOOD);
  box(-0.75, 0.6, 0, 0.1, 0.1, 1.5, DARK);
  for (const z of [-0.4, 0.4]) bar(shelf, [[-0.3, 0.7, z], [0.5, 0.82, z], [1.9, 0.98, z], [2.25, 1.0, z * 0.94]], 0.035, DARK);
  for (const side of [-1, 1]) {
    const rim = (r: number, i: number, z: number): Point => [(-0.75 + r * Math.cos((i * Math.PI) / 8)) * k, (0.64 + r * Math.sin((i * Math.PI) / 8)) * k, z * k], z0 = side * 0.66, z1 = side * 0.75;
    for (let i = 0; i < 16; i++) {
      m.face([rim(0.64, i, z0), rim(0.64, i + 1, z0), rim(0.64, i + 1, z1), rim(0.64, i, z1)], "#4d4640", 0.9);
      m.face([rim(0.54, i, z0), rim(0.54, i + 1, z0), rim(0.54, i + 1, z1), rim(0.54, i, z1)], WOOD, 0.75);
      for (const z of [z0, z1]) m.face([rim(0.54, i, z), rim(0.54, i + 1, z), rim(0.64, i + 1, z), rim(0.64, i, z)], WOOD);
      if (i % 2) continue;
      const spoke = (r: number, wide: number): Point => { const t = (i * Math.PI) / 8, [x = 0, y = 0, z = 0] = rim(r, i, side * 0.71); return [x - Math.sin(t) * wide * k, y + Math.cos(t) * wide * k, z]; };
      m.face([spoke(0.05, -0.03), spoke(0.55, -0.03), spoke(0.55, 0.03), spoke(0.05, 0.03)], WOOD, 0.95);
    }
    box(-0.75, 0.55, side * 0.74, 0.18, 0.18, 0.14, DARK);
  }
  for (let i = 0; i < 4 + (load % 3); i++) {
    const x = -1.42 + (i >> 1) * 0.46, z = i % 2 ? 0.27 : -0.26;
    if (load % 2 && i % 3 < 2) { basket(shelf, x, 0.79, z, 0.21, 0.3); heap(shelf, x, 1.07, z, 0.2, i + load); }
    else if (load === 2) amphora(shelf, x, 0.72, z, i);
    else sack(shelf, x, 0.79, z, i + load);
  }
}

const carts = new Map<string, CityMesh>();
/** The cart with the harness of its mule, made again when the animal's own model comes in. */
export function muleCart(load: number): CityMesh {
  const key = `${load}/${!!bodyModels("far")}`;
  let mesh = carts.get(key);
  if (!mesh) {
    const m = citySolids(), look = lookModel("horse", `amphitheatre.mule.${load}`)!;
    drawCart(m, load);
    harness(m, { m, unit: k }, look.mid, look.scale * MULE);
    carts.set(key, (mesh = asMesh(m)));
    mesh.radius = 2;
  }
  return mesh;
}
