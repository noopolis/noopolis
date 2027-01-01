// Where the carriageway runs, for view code that keeps people standing off it.
interface RoadSeg { ax: number; az: number; bx: number; bz: number; limit: number }

const roadIndex = new WeakMap<object, (x: number, z: number) => boolean>();
const CELL = 16;
const cellKey = (ix: number, iz: number): number => (ix + 32768) * 65536 + iz + 32768;

// A point is on a carriageway when it falls inside a road's width. Roads are binned so a square
// asks only the segments near each standing spot, and the same road list keeps that index.
export function carriagewayBlock(roads: readonly { points: readonly (readonly number[])[]; halfWidth: number }[]): (x: number, z: number) => boolean {
  const known = roadIndex.get(roads);
  if (known) return known;
  const buckets = new Map<number, RoadSeg[]>();
  const keep = (seg: RoadSeg, ix: number, iz: number): void => {
    const key = cellKey(ix, iz);
    const list = buckets.get(key);
    if (list) list.push(seg);
    else buckets.set(key, [seg]);
  };
  for (const road of roads) {
    const limit = road.halfWidth + 0.85;
    const pts = road.points;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!;
      const seg = { ax: a[0] ?? 0, az: a[2] ?? 0, bx: b[0] ?? 0, bz: b[2] ?? 0, limit };
      const minX = Math.floor((Math.min(seg.ax, seg.bx) - limit) / CELL);
      const maxX = Math.floor((Math.max(seg.ax, seg.bx) + limit) / CELL);
      const minZ = Math.floor((Math.min(seg.az, seg.bz) - limit) / CELL);
      const maxZ = Math.floor((Math.max(seg.az, seg.bz) + limit) / CELL);
      for (let ix = minX; ix <= maxX; ix++) for (let iz = minZ; iz <= maxZ; iz++) keep(seg, ix, iz);
    }
  }
  const test = (x: number, z: number): boolean => {
    const list = buckets.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return false;
    for (const seg of list) {
      const dx = seg.bx - seg.ax, dz = seg.bz - seg.az, len2 = dx * dx + dz * dz;
      const t = len2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((x - seg.ax) * dx + (z - seg.az) * dz) / len2));
      if (Math.hypot(x - (seg.ax + dx * t), z - (seg.az + dz * t)) <= seg.limit) return true;
    }
    return false;
  };
  roadIndex.set(roads, test);
  return test;
}
