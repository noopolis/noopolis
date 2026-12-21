// The cutaway has no ceiling. A camera standing inside also sees a neighbour's coplanar facade flicker through
// each party wall. Give these walls an inner face, leaving street windows uncovered.
import { earClip, fromOrigin, inFootprint, toWorld, wallEdges, type Point2, type WorldFloor } from "../../../shared/layout/index.ts";
import { cityMesh, type CityMesh } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";

const cache = new WeakMap<WorldFloor, CityMesh>();
export function floorLining(floor: WorldFloor, map: CityMap): CityMesh | undefined {
  const { frame, base, ceiling } = floor;
  if (!frame || frame.underground || frame.openFloors?.includes(floor.index)) return;
  const previous = cache.get(floor);
  if (previous) return previous;
  const mesh = cityMesh(), ring = frame.rings[0] ?? [];
  const at = (point: Point2, y: number) => toWorld(frame, fromOrigin(frame, point, y));
  for (const triangle of earClip(ring)) mesh.face(triangle.map(p => at(p, ceiling)), "#e9e1d3");
  for (const [a, b] of wallEdges(ring)) {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < .05) continue;
    const nx = -dz / length, nz = dx / length;
    const [x, , z] = at([(a[0] + b[0]) / 2 - nx * .08, (a[1] + b[1]) / 2 - nz * .08], base);
    if (!map.buildingsNear(x, z).some(b => !b.hidden && !b.outline && b.top > base && inFootprint([x, z], b.rings))) continue;
    const inset = (p: Point2, y: number) => at([p[0] + nx * .025, p[1] + nz * .025], y);
    mesh.face([inset(a, base), inset(a, ceiling), inset(b, ceiling), inset(b, base)], "#d9cbb0");
  }
  cache.set(floor, mesh);
  return mesh;
}
