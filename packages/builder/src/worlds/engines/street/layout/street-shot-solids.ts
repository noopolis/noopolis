// What stands between a street camera's eye and the people it frames, beyond walls: the furniture of the room a close-up
// is in (a counter, a cupboard, a table) and the furniture of a stop (its shelter, sign, poles and catenary masts). The
// solids are the drawn faces themselves, so a thin glass panel hides as much as it does on screen. Plain geometry over
// faces (street-shot.ts asks it through `ShotWorld.blocks`).
import { metres, type MeshFace, type WorldFloor } from "../../../shared/layout/index.ts";
import type { Vec3 } from "./street-shot.ts";

/** The triangles near a point, and whether a line of sight runs into one of them. */
export interface ShotSolids { readonly count: number; home?: WorldFloor; separates?(from: Vec3, to: Vec3): boolean; blocks(from: Vec3, to: Vec3): boolean }

const EPS = 1e-7;

/** The faces within `radius` of `centre` (on the ground plan) as solids an eye's sight may run into. Faces drawn as a
 *  body's figure are people, not furniture, and the floor or ground under everyone (`below`) never hides anyone. */
export function shotSolids(faces: Iterable<MeshFace>, centre: Vec3, radius: number, below = -Infinity, home?: WorldFloor): ShotSolids {
  const furniture = triangles(faces, centre, radius, below);
  if (!home) return furniture;
  // The cutaway stops at the low wall. The furnished flat continues each partition up to
  // the ceiling, with a jamb at either end. Keep these even when furniture fills the view.
  const panels = home.partitions.map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], k = metres(.1) * home.sy / (Math.hypot(dx, dz) || 1);
    const left = [a[0] - k * dx, home.base, a[2] - k * dz], right = [b[0] + k * dx, home.base, b[2] + k * dz];
    return { points: [left, right, [right[0]!, home.ceiling, right[2]!], [left[0]!, home.ceiling, left[2]!]] };
  });
  const walls = triangles(panels, centre, Infinity, below);
  return { ...furniture, home, separates: walls.blocks };
}

function triangles(faces: Iterable<Pick<MeshFace, "points" | "figure">>, centre: Vec3, radius: number, below: number): ShotSolids {
  const tris: number[] = [];
  for (const face of faces) {
    const pts = face.points;
    if (face.figure || pts.length < 3) continue;
    let near = false, top = -Infinity;
    for (const p of pts) {
      if (Math.hypot((p[0] ?? 0) - centre[0], (p[2] ?? 0) - centre[2]) < radius) near = true;
      top = Math.max(top, p[1] ?? 0);
    }
    if (!near || top <= below) continue;
    const a = pts[0] ?? [];
    for (let i = 2; i < pts.length; i++) {
      const b = pts[i - 1] ?? [], c = pts[i] ?? [];
      const ax = a[0] ?? 0, ay = a[1] ?? 0, az = a[2] ?? 0;
      tris.push(ax, ay, az, (b[0] ?? 0) - ax, (b[1] ?? 0) - ay, (b[2] ?? 0) - az, (c[0] ?? 0) - ax, (c[1] ?? 0) - ay, (c[2] ?? 0) - az);
    }
  }
  const data = Float64Array.from(tris), count = data.length / 9;
  return {
    count,
    // Whether the segment from one point to the other passes through a triangle (Moller and Trumbore).
    blocks(from, to) {
      const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
      for (let t = 0; t < data.length; t += 9) {
        const ux = data[t + 3]!, uy = data[t + 4]!, uz = data[t + 5]!, vx = data[t + 6]!, vy = data[t + 7]!, vz = data[t + 8]!;
        const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
        if (Math.abs(det) < EPS) continue;
        const inv = 1 / det, sx = from[0] - data[t]!, sy = from[1] - data[t + 1]!, sz = from[2] - data[t + 2]!;
        const u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const k = (vx * qx + vy * qy + vz * qz) * inv;
        if (k > EPS && k < 1 - EPS) return true;
      }
      return false;
    },
  };
}
