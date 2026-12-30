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

const FACES_PER_STEP = 4000;

// Vertical intersections with the actual mesh, shared by weather and rooftop fixtures.
export function citySurfaceIndex<F extends SurfaceFace>(bounds: Bounds, faces: readonly F[],
  isPavement: (face: F, top: number) => boolean = () => false): SurfaceIndex {
  const steps = citySurfaceIndexInSteps(bounds, faces, isPavement);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** Stepped version of `citySurfaceIndex` that yields every 4,000 faces so large real-city meshes never stall the main thread. */
export function* citySurfaceIndexInSteps<F extends SurfaceFace>(bounds: Bounds, faces: readonly F[],
  isPavement: (face: F, top: number) => boolean = () => false): Generator<void, SurfaceIndex, void> {
  const [left = 0, right = 0, back = 0, front = 0] = bounds;
  // At most 64 cells a side, none under half a unit: inside a furnished room every unit holds hundreds of triangles,
  // and a sample tries each one in its cell.
  const cell = Math.max(.5, (right - left) / 64, (front - back) / 64);
  const columns = 1 + Math.floor((right - left) / cell);
  const rows = 1 + Math.floor((front - back) / cell);
  const bins = new Array<Triangle[] | undefined>(columns * rows);
  const binMinY = new Float64Array(columns * rows).fill(Infinity);
  const binMaxY = new Float64Array(columns * rows).fill(-Infinity);
  const column = (x: number): number => Math.floor((x - left) / cell);
  const row = (z: number): number => Math.floor((z - back) / cell);
  let height = 0;

  for (let f = 0; f < faces.length; f++) {
    if (f > 0 && f % FACES_PER_STEP === 0) yield;
    const face = faces[f]!;
    // Detail tags change how these fixed surfaces are drawn, never whether they support a body.
    if (face.figure && !face.figure.startsWith("galley/") && face.figure !== "lounge/sofa" && face.figure !== "balcony/frame") continue;
    const pts = face.points, n = pts.length;
    if (n < 3) continue;
    const a = pts[0]!;
    const ax = a[0] ?? 0, ay = a[1] ?? 0, az = a[2] ?? 0;
    for (let i = 2; i < n; i++) {
      const b = pts[i - 1]!, c = pts[i]!;
      const px = b[0] ?? 0, py = b[1] ?? 0, pz = b[2] ?? 0;
      const qx = c[0] ?? 0, qy = c[1] ?? 0, qz = c[2] ?? 0;
      const bx = px - ax, bz = pz - az, cx = qx - ax, cz = qz - az;
      const det = bx * cz - bz * cx;
      if (Math.abs(det) < 1e-6) continue;
      const low = ay < py ? (ay < qy ? ay : qy) : (py < qy ? py : qy);
      const top = ay > py ? (ay > qy ? ay : qy) : (py > qy ? py : qy);
      // Cache the two barycentric weights for vertical rays through this triangle.
      const invDet = 1 / det;
      const tri: Triangle = { x: ax, z: az, y: ay, by: py - ay, cy: qy - ay,
        ux: cz * invDet, uz: -cx * invDet, vx: -bz * invDet, vz: bx * invDet, top, ground: isPavement(face, top) };
      const minX = ax < px ? (ax < qx ? ax : qx) : (px < qx ? px : qx);
      const maxX = ax > px ? (ax > qx ? ax : qx) : (px > qx ? px : qx);
      const minZ = az < pz ? (az < qz ? az : qz) : (pz < qz ? pz : qz);
      const maxZ = az > pz ? (az > qz ? az : qz) : (pz > qz ? pz : qz);
      const x0 = Math.max(0, column(minX));
      const x1 = Math.min(columns - 1, column(maxX));
      const z0 = Math.max(0, row(minZ));
      const z1 = Math.min(rows - 1, row(maxZ));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const idx = z * columns + x;
        let bin = bins[idx];
        if (!bin) bins[idx] = bin = [];
        bin.push(tri);
        if (low < binMinY[idx]!) binMinY[idx] = low;
        if (top > binMaxY[idx]!) binMaxY[idx] = top;
      }
      if (top > height) height = top;
    }
  }
  yield;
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
