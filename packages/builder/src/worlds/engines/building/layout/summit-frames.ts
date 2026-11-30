// Camera frames for the summit hall: the box around a delegation room or the whole hall.
export type Point3 = [number, number, number];

export interface SceneFrame {
  points: readonly Point3[];
  // [left, right, back, front] on the floor plane.
  bounds: [number, number, number, number];
  height: number;
  center: Point3;
}

// The parts of a room label and a summit layout the framing reads.
interface RoomLabel { center: readonly [number, number, number] }
interface RoomSize { rw: number; rd: number }

// The corners of a box around (x, z), rx and rz to each side, from bottom to top.
export function corners(x: number, z: number, rx: number, rz: number, bottom: number, top: number): Point3[] {
  const points: Point3[] = [];
  for (const dx of [-rx, rx])
    for (const dz of [-rz, rz]) for (const y of [bottom, top]) points.push([x + dx, y, z + dz]);
  return points;
}

// The eight corners a camera keeps in view when it frames one room.
export function roomCorners(label: RoomLabel, b: RoomSize): Point3[] {
  const [x, y, z] = label.center;
  return corners(x, z, b.rw * 0.61, b.rd * 0.64, y - 0.58, y + 2);
}

export function frameOf(points: readonly Point3[]): SceneFrame {
  const extent = (i: 0 | 1 | 2): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    for (const p of points) {
      lo = Math.min(lo, p[i]);
      hi = Math.max(hi, p[i]);
    }
    return [lo, hi];
  };
  const [l, r] = extent(0), [bottom, top] = extent(1), [back, front] = extent(2);
  return {
    points,
    bounds: [l, r, back, front],
    height: top - bottom,
    center: [(l + r) / 2, (top + bottom) / 2, (back + front) / 2],
  };
}
