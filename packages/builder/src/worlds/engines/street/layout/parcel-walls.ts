import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import type { StreetBuilding } from "./street-scene.ts";

// A parcel's walls fill its lot from edge to edge.
export function parcelWalls(mesh: CitySolids, place: StreetBuilding, y: number, height: number, material: Material): void {
  const { x, z, shell: { width, depth } } = place;
  const left = x - width / 2, right = x + width / 2;
  mesh.box((left + right) / 2, y, z, right - left, height, depth, material);
}
