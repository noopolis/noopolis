// The parts traffic models are built from: wheels, extruded profiles and draught animals. Local +X is the direction
// of travel, +Y up; every dimension is in the city's model metres.
import type { Material, MeshSink } from "./city-mesh.ts";
import type { Point } from "../layout/index.ts";
import { bodyMesh, bodyModels } from "./body-models.ts";
import { drawMount } from "./body-glb-pets.ts";

export type Pair = readonly [number, number];
export const glass = "#385b64", tyres = "#34413f", chrome = "#b9cbc0", cream = "#f3e4be";
export const timber = "#987147", plank = "#a58157", spoke = "#d1ab72";

// The quad between corners i and j of two rings.
export function strip(m: MeshSink, a: readonly Point[], b: readonly Point[], i: number, j: number, color: Material, light?: number): void {
  const [a0, a1, b1, b0] = [a[i], a[j], b[j], b[i]];
  if (a0 && a1 && b1 && b0) m.face([a0, a1, b1, b0], color, light);
}

// One wheel as a model draws it: its axle's place, size and kind.
export interface WheelSpec { x: number; y: number; z: number; radius: number; depth: number; open: boolean; wood: boolean; solid: boolean }

// While a model is built with its wheels listed, each wheel lands here; `apart` leaves them out of the model itself.
let listed: { wheels: WheelSpec[]; apart: boolean } | null = null;

/** Builds a model while listing its wheels; with `apart` the model is drawn without them (traffic-rig.ts turns them). */
export function listingWheels(build: () => void, apart: boolean): WheelSpec[] {
  const outer = listed;
  listed = { wheels: [], apart };
  try {
    build();
    return listed.wheels;
  } finally {
    listed = outer;
  }
}

// `open` draws spokes instead of a hub; `wood` paints the tyre and spokes timber; `solid` is a plank disc.
export function wheel(m: MeshSink, x: number, y: number, z: number, radius: number, depth: number, open = false, wood = false, solid = false): void {
  if (listed) {
    listed.wheels.push({ x, y, z, radius, depth, open, wood, solid });
    if (listed.apart) return;
  }
  const ring = (r: number, side: number): Point[] => Array.from({ length: 8 }, (_, i): Point => {
    const a = i * Math.PI / 4;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z + side * depth / 2];
  });
  const left = ring(radius, -1), right = ring(radius, 1), color = wood ? "#76573d" : tyres;
  for (let i = 0; i < 8; i++) strip(m, left, right, i, (i + 1) % 8, color, .82);
  for (const side of [-1, 1]) {
    const outside = side > 0 ? right : left;
    if (solid) {
      m.face(outside, "#8a6a49", side > 0 ? .9 : .8);
      m.box(x, y - .05, z + side * depth * .52, .12, .1, .02, "#5e4733");
      continue;
    }
    const inside = ring(radius * (open ? .74 : .52), side);
    for (let i = 0; i < 8; i++) strip(m, outside, inside, i, (i + 1) % 8, color);
    if (!open) m.face(inside, chrome, .79);
    else {
      m.box(x, y - radius * .78, z + side * depth * .48, .038, radius * 1.56, .022, wood ? spoke : chrome);
      m.box(x, y - .018, z + side * depth * .48, radius * 1.56, .036, .022, wood ? spoke : chrome);
    }
  }
}

// Extrude a profile along the axle. The two ends give windscreens and boat bows a clear silhouette.
export function profile(m: MeshSink, points: readonly Pair[], width: number, color: Material, edges: readonly Material[] = []): void {
  const side = (z: number): Point[] => points.map(([x, y]): Point => [x, y, z]);
  const left = side(-width / 2), right = side(width / 2);
  m.face(left, color, .8);
  m.face(right, color, .94);
  for (let i = 0; i < points.length; i++) strip(m, left, right, i, (i + 1) % points.length, edges[i] || color);
}

// A horse facing +X, its body centred at x and z.
export function horse(m: MeshSink, x: number, z = 0, coat = "#a77c57"): void {
  const mount = bodyMesh(bodyModels("far"), "horse/standing/mid");
  if (mount) return drawMount(m, mount, x, z, coat);
  m.box(x, .57, z, 1.08, .42, .39, coat);
  for (const end of [-1, 1]) for (const side of [-1, 1])
    m.box(x + end * .37, 0, z + side * .135, .115, .62, .105, "#705840");
  m.box(x + .35, .9, z, .30, .50, .265, coat);
  m.box(x + .53, 1.23, z, .52, .21, .225, coat);
  for (const s of [-1, 1]) m.box(x + .40, 1.42, z + s * .083, .08, .12, .058, "#816047");
  m.box(x - .55, .48, z, .12, .44, .11, "#655344");
}

// An ox facing +X: lower, broader and heavier than a horse, with horns and a hump at the yoke.
export function ox(m: MeshSink, x: number, z = 0): void {
  const hide = "#cdb796", legs = "#8b7558";
  m.box(x, .45, z, 1.18, .5, .46, hide);
  for (const end of [-1, 1]) for (const side of [-1, 1])
    m.box(x + end * .4, 0, z + side * .15, .14, .48, .13, legs);
  m.box(x + .38, .9, z, .26, .12, .36, hide);
  m.box(x + .66, .6, z, .34, .3, .3, "#bfa684");
  m.box(x + .84, .62, z, .07, .14, .2, "#7d6a55");
  for (const s of [-1, 1]) m.box(x + .62, .9, z + s * .16, .07, .06, .12, "#efe4cc");
  m.box(x - .6, .38, z, .08, .42, .08, "#9c8466");
}

// A pair of draught animals side by side with a yoke across their necks and a pole back to the vehicle at `pole`.
export function team(m: MeshSink, front: number, pole: number, animal: "horse" | "ox", gap: number): void {
  for (const side of [-1, 1]) (animal === "ox" ? ox : horse)(m, front, side * gap);
  const yoke = animal === "ox" ? .92 : 1.08;
  m.box(front + .4, yoke, 0, .08, .06, gap * 2 + .4, "#6f5236");
  m.box((front + .4 + pole) / 2, yoke - .3, 0, front + .4 - pole, .06, .07, timber);
}
