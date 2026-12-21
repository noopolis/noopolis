// Whether one vertical prism stands between the camera and another: some camera ray that leaves a point of the target
// reaches a point of the occluder before the camera. Rays run along the parallel camera's `front` (toward the camera),
// so the target swept toward the camera is a prism slid along one direction, and the test reduces to whether the
// occluder's footprint meets the target's footprint slid over the run of that ray which stays inside the occluder's
// heights. Footprints that only touch (a party wall, a sliver two mapped walls share) never count: each ring is first
// drawn in a little, the occluder more than the target, so a wall must cover the line of sight to count.
export type FlatPoint = readonly [number, number];
export type Vector3 = readonly [number, number, number];

// How far a level camera's rays reach, and how level counts as level.
const FAR = 400, FLAT = 1e-4;

/** A ring drawn in by `by` along each edge's inward normal (mitred), limited so a thin footprint never turns over. */
export function insetRing(ring: readonly FlatPoint[], by: number): FlatPoint[] {
  const points = ring.filter((p, i) => { const q = ring[(i + ring.length - 1) % ring.length]!; return p[0] !== q[0] || p[1] !== q[1]; });
  const n = points.length;
  if (n < 3 || by <= 0) return points.map((p): FlatPoint => [p[0], p[1]]);
  let area = 0, perimeter = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i]!, b = points[(i + 1) % n]!;
    area += a[0] * b[1] - b[0] * a[1];
    perimeter += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const step = Math.min(by, 0.4 * Math.abs(area / 2) / Math.max(perimeter, 1e-9)), side = area > 0 ? 1 : -1;
  // The inward normal of the edge from a to b, for a ring wound either way.
  const inward = (a: FlatPoint, b: FlatPoint): FlatPoint => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [-side * dz / length, side * dx / length];
  };
  return points.map((p, i): FlatPoint => {
    const before = inward(points[(i + n - 1) % n]!, p), after = inward(p, points[(i + 1) % n]!);
    const mitre = step / Math.max(0.25, 1 + before[0] * after[0] + before[1] * after[1]);
    return [p[0] + (before[0] + after[0]) * mitre, p[1] + (before[1] + after[1]) * mitre];
  });
}

function inside(x: number, z: number, ring: readonly FlatPoint[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i]!, [bx, bz] = ring[j]!;
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) hit = !hit;
  }
  return hit;
}

const cross = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number): number =>
  (bx - ax) * (cz - az) - (bz - az) * (cx - ax);

function crosses(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): boolean {
  const d1 = cross(cx, cz, dx, dz, ax, az), d2 = cross(cx, cz, dx, dz, bx, bz);
  const d3 = cross(ax, az, bx, bz, cx, cz), d4 = cross(ax, az, bx, bz, dx, dz);
  return d1 * d2 <= 0 && d3 * d4 <= 0 &&
    Math.max(ax, bx) >= Math.min(cx, dx) && Math.max(cx, dx) >= Math.min(ax, bx) &&
    Math.max(az, bz) >= Math.min(cz, dz) && Math.max(cz, dz) >= Math.min(az, bz);
}

// Whether the segment from a to b meets the area of a ring: an end inside it or a crossing with one of its edges.
function segmentMeets(ax: number, az: number, bx: number, bz: number, ring: readonly FlatPoint[]): boolean {
  if (inside(ax, az, ring)) return true;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const p = ring[j]!, q = ring[i]!;
    if (crosses(ax, az, bx, bz, p[0], p[1], q[0], q[1])) return true;
  }
  return false;
}

/** Whether `occluder` meets `target` slid along (dx, dz) by any amount between `from` and `to`. */
export function sweepMeets(target: readonly FlatPoint[], occluder: readonly FlatPoint[], dx: number, dz: number, from: number, to: number): boolean {
  if (target.length < 3 || occluder.length < 3 || to < from) return false;
  const ax = dx * from, az = dz * from, bx = dx * to, bz = dz * to;
  // A corner of the occluder over the slid target, a corner of the slid target in the occluder, or two edges crossing.
  for (const [x, z] of occluder) if (segmentMeets(x - bx, z - bz, x - ax, z - az, target)) return true;
  for (const [x, z] of target) if (segmentMeets(x + ax, z + az, x + bx, z + bz, occluder)) return true;
  for (let i = 0, j = occluder.length - 1; i < occluder.length; j = i++) {
    const p = occluder[j]!, q = occluder[i]!;
    for (let k = 0, l = target.length - 1; k < target.length; l = k++) {
      const c = target[l]!, d = target[k]!;
      if (crosses(p[0], p[1], q[0], q[1], c[0] + ax, c[1] + az, d[0] + ax, d[1] + az)) return true;
      if (crosses(p[0], p[1], q[0], q[1], c[0] + bx, c[1] + bz, d[0] + bx, d[1] + bz)) return true;
    }
  }
  return false;
}

/** The run of camera ray, from a target standing over [low, high], that stays within an occluder's [bottom, top]. */
export function rayRun(front: Vector3, low: number, high: number, bottom: number, top: number): readonly [number, number] | null {
  const fy = front[1];
  if (fy <= FLAT) return bottom <= high && top >= low ? [0, FAR] : null;
  const from = Math.max(0, (bottom - high) / fy), to = (top - low) / fy;
  return to >= from ? [from, to] : null;
}

/**
 * Whether a prism over the drawn-in `occluder` ring ([bottom, top]) stands between the camera and some point of the
 * prism over the drawn-in `target` ring ([low, high]).
 */
export function prismCoversPrism(target: readonly FlatPoint[], low: number, high: number,
  occluder: readonly FlatPoint[], bottom: number, top: number, front: Vector3): boolean {
  const run = rayRun(front, low, high, bottom, top);
  return !!run && sweepMeets(target, occluder, front[0], front[2], run[0], run[1]);
}
