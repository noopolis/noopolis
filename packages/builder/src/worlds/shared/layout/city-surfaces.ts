import type { Bounds, Point } from "./scene-camera.ts";

// The part of a mesh face the surface index reads.
export interface SurfaceFace { figure?: string | null | undefined; points: readonly Point[] }

// A triangle with its two barycentric weights cached for vertical rays.
interface Triangle { x: number; z: number; y: number; by: number; cy: number; ux: number; uz: number; vx: number; vz: number; top: number; ground: boolean }

export interface SurfaceIndex {
  height: number;
  sample(x: number, z: number, groundOnly?: boolean, ceiling?: number): number;
  /** False when no mesh triangle overlaps the [minX..maxX] x [minZ..maxZ] footprint with a vertex at or below maxY. */
  hasSurface(minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number): boolean;
}

// Vertical intersections with the actual mesh, shared by weather and rooftop fixtures.
export function citySurfaceIndex<F extends SurfaceFace>(bounds: Bounds, faces: readonly F[],
  isPavement: (face: F, top: number) => boolean = () => false): SurfaceIndex {
  const [left = 0, right = 0, back = 0, front = 0] = bounds;
  const cell = Math.max(2, (right - left) / 128, (front - back) / 128);
  const columns = 1 + Math.floor((right - left) / cell);
  const rows = 1 + Math.floor((front - back) / cell);
  const bins = new Array<Triangle[] | undefined>(columns * rows);
  const binMinY = new Float64Array(columns * rows).fill(Infinity);
  const binMaxY = new Float64Array(columns * rows).fill(-Infinity);
  const column = (x: number): number => Math.floor((x - left) / cell);
  const row = (z: number): number => Math.floor((z - back) / cell);
  let height = 0;

  for (const face of faces) {
    if (face.figure) continue;
    const a = face.points[0];
    if (!a) continue;
    const [ax = 0, ay = 0, az = 0] = a;
    for (let i = 2; i < face.points.length; i++) {
      const b = face.points[i - 1], c = face.points[i];
      if (!b || !c) continue;
      const [px = 0, py = 0, pz = 0] = b, [qx = 0, qy = 0, qz = 0] = c;
      const bx = px - ax, bz = pz - az, cx = qx - ax, cz = qz - az;
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-6) continue;
      const low = Math.min(ay, py, qy), top = Math.max(ay, py, qy);
      // Cache the two barycentric weights for vertical rays through this triangle.
      const tri: Triangle = { x: ax, z: az, y: ay, by: py - ay, cy: qy - ay,
        ux: cz / det, uz: -cx / det, vx: -bz / det, vz: bx / det, top, ground: isPavement(face, top) };
      const x0 = Math.max(0, column(Math.min(ax, px, qx)));
      const x1 = Math.min(columns - 1, column(Math.max(ax, px, qx)));
      const z0 = Math.max(0, row(Math.min(az, pz, qz)));
      const z1 = Math.min(rows - 1, row(Math.max(az, pz, qz)));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const idx = z * columns + x;
        (bins[idx] ??= []).push(tri);
        if (low < binMinY[idx]!) binMinY[idx] = low;
        if (top > binMaxY[idx]!) binMaxY[idx] = top;
      }
      height = Math.max(height, top);
    }
  }
  for (const bin of bins) bin?.sort((a, b) => b.top - a.top);

  function sample(x: number, z: number, groundOnly?: boolean, ceiling = Infinity): number {
    if (x < left || x > right || z < back || z > front) return -Infinity;
    let best = -Infinity;
    const bin = bins[row(z) * columns + column(x)];
    if (bin) for (const t of bin) {
      if (t.top <= best) break;
      if (groundOnly && !t.ground) continue;
      const dx = x - t.x, dz = z - t.z;
      const u = dx * t.ux + dz * t.uz, v = dx * t.vx + dz * t.vz;
      if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
      const y = t.y + u * t.by + v * t.cy;
      if (y <= ceiling) best = Math.max(best, y);
    }
    return best;
  }

  function hasSurface(minX: number, maxX: number, minZ: number, maxZ: number, minY: number, maxY: number): boolean {
    if (maxX < left || minX > right || maxZ < back || minZ > front) return false;
    const x0 = Math.max(0, column(minX)), x1 = Math.min(columns - 1, column(maxX));
    const z0 = Math.max(0, row(minZ)), z1 = Math.min(rows - 1, row(maxZ));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const idx = z * columns + x;
      if (bins[idx] && binMinY[idx]! <= maxY && binMaxY[idx]! >= minY) return true;
    }
    return false;
  }

  return { height, sample, hasSurface };
}
