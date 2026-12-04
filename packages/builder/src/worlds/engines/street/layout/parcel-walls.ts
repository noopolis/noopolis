import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import type { StreetBuilding } from "./street-scene.ts";

// Each cutaway owns its own masonry at a shared parcel boundary.
export function parcelWalls(mesh: CitySolids, place: StreetBuilding, y: number, height: number, material: Material): void {
  const { x, z, attachedLeft, attachedRight, shell: { width, depth } } = place;
  const halfWall = .06;
  const left = x - width / 2, right = x + width / 2;
  if (attachedLeft) mesh.box(left + halfWall / 2, y, z, halfWall, height, depth, material);
  if (attachedRight) mesh.box(right - halfWall / 2, y, z, halfWall, height, depth, material);
  const a = left + (attachedLeft ? halfWall : 0), b = right - (attachedRight ? halfWall : 0);
  mesh.box((a + b) / 2, y, z, b - a, height, depth, material);
}
