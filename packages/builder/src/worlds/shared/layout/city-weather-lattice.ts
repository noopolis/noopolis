import { clamp } from "./city-weather-geometry.ts";
import type { AxisView } from "./scene-camera.ts";

// The ground a view looks at, in world units: a box on the ground plane and the view's width across. Rain and
// puddles are laid on a world-anchored lattice sized to it, so they read the same at every zoom and stay put on a pan.
export interface ViewWindow { x0: number; z0: number; x1: number; z1: number; across: number }

// A hash in [0, 1) of a lattice cell, its level and a salt.
export function cellHash(seed: number, i: number, j: number, level: number, salt: number): number {
  let h = Math.imul(seed ^ salt * 0x27d4eb2d, 0x9e3779b1) ^ Math.imul(i, 0x85ebca6b) ^ Math.imul(j, 0xc2b2ae35) ^ Math.imul(level + 77, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

// One number per lattice cell, exact in a double.
export const cellKey = (level: number, i: number, j: number): number =>
  ((level + 40) * 2097152 + (i + 1048576)) * 2097152 + (j + 1048576);

// The lattice of side 2^level covering a window, enlarged until it holds at most `capacity` cells.
export interface Lattice { cell: number; level: number; i0: number; j0: number; cols: number; rows: number }

export function lattice(window: ViewWindow, target: number, capacity: number, minimum: number, out: Lattice): Lattice {
  let level = Math.round(Math.log2(Math.max(minimum, window.across / target)));
  for (;;) {
    const cell = 2 ** level;
    out.cell = cell; out.level = level;
    out.i0 = Math.floor(window.x0 / cell); out.j0 = Math.floor(window.z0 / cell);
    out.cols = Math.max(0, Math.floor(window.x1 / cell) - out.i0 + 1); out.rows = Math.max(0, Math.floor(window.z1 / cell) - out.j0 + 1);
    if (out.cols * out.rows <= capacity) return out;
    level++;
  }
}

// The ground box a camera sees, clipped to the world's bounds and grown by `margin` units; the whole world without one.
export function viewWindow(view: AxisView | undefined, bounds: readonly number[], ground: number, margin: number, out: ViewWindow): ViewWindow {
  const [left = 0, right = 0, back = 0, front = 0] = bounds;
  if (!view) {
    out.x0 = left; out.x1 = right; out.z0 = back; out.z1 = front;
    out.across = Math.min(right - left, front - back);
    return out;
  }
  const c = view.right[0], s = -view.right[2], ct = -view.down[1], st = view.front[1];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < 4; k++) {
    const u = ((k & 1 ? view.w : 0) - view.ox) / view.scale;
    const v = Math.abs(st) > 1e-6 ? (((k & 2 ? view.h : 0) - view.oy) / view.scale + ground * ct) / st : 0;
    const x = u * c + v * s, z = -u * s + v * c;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  out.x0 = clamp(x0 - margin, left, right); out.x1 = clamp(x1 + margin, left, right);
  out.z0 = clamp(z0 - margin, back, front); out.z1 = clamp(z1 + margin, back, front);
  out.across = view.w / view.scale;
  return out;
}

// Accepts the street and building engines' cameras; anything else (or none) leaves the weather on the whole world.
export function isView(camera: unknown): camera is AxisView {
  if (!camera || typeof camera !== "object") return false;
  const v = camera as Record<string, unknown>, scale = v["scale"];
  return Array.isArray(v["right"]) && Array.isArray(v["down"]) && Array.isArray(v["front"]) && typeof scale === "number" && scale > 0 &&
    typeof v["ox"] === "number" && typeof v["oy"] === "number" && typeof v["w"] === "number" && typeof v["h"] === "number";
}
