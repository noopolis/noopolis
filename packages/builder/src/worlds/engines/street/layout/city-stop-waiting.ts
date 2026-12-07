import type { MapArea } from "@noopolis/model";
import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import type { WaitingSlot } from "../../../shared/layout/street-waiting-space.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import type { Point3, StreetStop } from "./street-path-types.ts";

const gap2 = (a: Point3, b: Point3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * Generates clean local sidewalk waiting slots around a real-map transit stop (`stop.walk`).
 * On real-map cities, sidewalks are rendered from `CityMap` tiles rather than `city.mesh.faces`,
 * so mesh-based `waitingSpace` overflows to distant park faces. Sampling against the map clearance
 * index keeps waiting riders right beside their shelter or pole, off the boarding door node and
 * clear of road carriageways, rails, crossings, water and buildings.
 */
export function realMapWaitingSpace(
  mapCity: string,
  stop: StreetStop,
  scale: number,
  shelterAt?: Point3,
  mapArea?: MapArea,
): (index: number) => WaitingSlot | undefined {
  const index = stopClearanceIndex(cityMapFor(mapCity, mapArea));
  const root = stop.walk;
  const dx = stop.ride[0] - root[0], dz = stop.ride[2] - root[2];
  const dist = Math.hypot(dx, dz);
  // Forward unit vector toward the vehicle lane; tangent runs along the sidewalk.
  let nx = dist > 0.01 ? dx / dist : 1, nz = dist > 0.01 ? dz / dist : 0;
  if (dist <= 0.01 && shelterAt) {
    const sx = root[0] - shelterAt[0], sz = root[2] - shelterAt[2], sd = Math.hypot(sx, sz);
    if (sd > 0.01) { nx = sx / sd; nz = sz / sd; }
  }
  const tx = -nz, tz = nx;
  const pitch = 0.8 * scale;
  const minDoorGap = 0.76 * scale;
  const minSlotGap = 0.78 * scale;
  const margin = 0.08 * scale;

  const uSteps = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8];
  const vSteps = [0, 1, -0.45, 2, 3];
  const slots: WaitingSlot[] = [];

  for (const vMul of vSteps) {
    for (const uMul of uSteps) {
      const u = uMul * pitch, v = vMul * pitch;
      const x = root[0] + tx * u - nx * v;
      const z = root[2] + tz * u - nz * v;
      const at: Point3 = [x, root[1], z];
      const d = gap2(at, root);
      if (d < minDoorGap || d > 9 * scale) continue;
      if (slots.some((s) => gap2(s.at, at) < minSlotGap)) continue;
      if (index.pointViolations(x, z, margin).length > 0) continue;
      // Ensure the straight step from the stop does not cross a road, rail, water or building.
      const mx = (root[0] + x) / 2, mz = (root[2] + z) / 2;
      if (index.pointViolations(mx, mz, 0).length > 0) continue;
      const path = sampledPath([{ from: root, to: at, length: d, surface: "platform", mode: "walk" }]);
      slots.push({ at, distance: d, path });
    }
  }

  const priority = (slot: WaitingSlot): number =>
    slot.distance + (shelterAt ? gap2(slot.at, shelterAt) * 0.45 : 0);
  slots.sort((a, b) => priority(a) - priority(b));

  return (i: number) => slots[i];
}
