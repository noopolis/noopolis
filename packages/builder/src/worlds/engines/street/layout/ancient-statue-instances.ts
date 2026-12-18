// Instancing helpers for classical statues in backdrop landmarks (layout layer: pure CitySolids, zero three.js).
// When a landmark CitySolids carries an `instances` collector, repeated sculptures emit one canonical unit-scale
// prototype per visual signature (near + lean far silhouette) so TileProps batches them into GPU-instanced draws.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

/** Stable compact key for a CitySolids material (string hex, AncientPaint, or emissive). */
export function materialKey(mat: Material | undefined): string {
  if (!mat) return "-";
  if (typeof mat === "string") return mat;
  if ("finish" in mat) return `${mat.finish}:${mat.hex}`;
  return mat.hex;
}

/** Queues a canonical GPU-instanced sculpture prototype on `m.instances`, returning true when instanced. */
export function queueStatueInstance(
  m: CitySolids,
  key: string,
  at: Point2,
  y: number,
  yaw: number,
  scale: number,
  buildNear: (target: CitySolids) => void,
  buildFar: (target: CitySolids) => void,
): boolean {
  if (!m.instances) return false;
  m.instances.push({ key, at: [at[0], y, at[1]], yaw, scale, keepFar: true, buildNear, buildFar });
  return true;
}

/** Lean 3-box far silhouette for a canonical 2.2 m standing classical statue (18 quads = 36 tris vs ~320 near). */
export function standingStatueFar(target: CitySolids, body: Material, drape: Material, stone: Material): void {
  target.box(0, 0, 0, 0.62 / M, 0.1 / M, 0.56 / M, stone, 0);
  target.box(0, 0.1 / M, 0, 0.42 / M, 1.56 / M, 0.46 / M, drape, 0);
  target.box(0, 1.72 / M, 0, 0.24 / M, 0.34 / M, 0.24 / M, body, 0);
}

/** Lean 3-box far silhouette for a canonical 2.6 m enthroned deity. */
export function enthronedStatueFar(target: CitySolids, body: Material, drape: Material, throne: Material): void {
  target.box(-0.08 / M, 0, 0, 0.92 / M, 1.5 / M, 1.06 / M, throne, 0);
  target.box(0.08 / M, 0.78 / M, 0, 0.68 / M, 1.08 / M, 0.68 / M, drape, 0);
  target.box(-0.04 / M, 1.9 / M, 0, 0.34 / M, 0.42 / M, 0.34 / M, body, 0);
}

/** Lean far silhouette for a canonical 3.2 m reclining river god. */
export function riverGodFar(target: CitySolids, marble: Material, water: Material, accent: Material): void {
  target.box(0, 0, 0, 3.5 / M, 0.7 / M, 1.55 / M, marble, 0);
  target.box(0, 0.32 / M, 0.62 / M, 3.2 / M, 0.36 / M, 0.26 / M, water, 0);
  target.box(-0.2 / M, 0.7 / M, 0, 2.4 / M, 0.68 / M, 0.72 / M, marble, 0);
  target.box(0.76 / M, 1.38 / M, 0, 0.5 / M, 0.9 / M, 0.5 / M, accent, 0);
}

/** Lean far silhouette for a canonical scale-1 equestrian bronze. */
export function equestrianFar(target: CitySolids, bronze: Material): void {
  target.box(0, 0, 0, 1.68 / M, 1.48 / M, 0.58 / M, bronze, 0);
  target.box(0.06 / M, 1.46 / M, 0, 0.44 / M, 0.96 / M, 0.44 / M, bronze, 0);
}

/** Lean far silhouette for a canonical 2.2 m couchant Egyptian sphinx. */
export function sphinxFar(target: CitySolids, stone: Material, base: Material): void {
  target.box(0, 0, 0, 2.4 / M, 0.62 / M, 1.05 / M, base, 0);
  target.box(0, 0.62 / M, 0, 1.9 / M, 0.78 / M, 0.72 / M, stone, 0);
  target.box(0.42 / M, 1.24 / M, 0, 0.44 / M, 0.54 / M, 0.48 / M, stone, 0);
}
