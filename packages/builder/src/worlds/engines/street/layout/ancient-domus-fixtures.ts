// Generic classical courtyard peristyle interior fixtures (layout layer: zero three.js, zero city names).
// Renders a sunlit travertine ambulatory, marble peristyle columns, planted garden and water basin
// inside the open courtyard hole of an opened courtyard house.
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { earClip, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import { toPlan, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { ancientColumn } from "./ancient-orders.ts";
import type { Point2 } from "./street-path-types.ts";

const STONE = "#d6cab2";
const MARBLE = "#eee6d6";
const TRIM = "#e2d7c2";
const GARDEN = "#5f7c4b";
const WATER = "#5c8f8e";

/** Builds FloorFixtures for floor 0 that dress every open courtyard hole as a peristyle garden. */
export function ancientCourtyardFixtures(
  worldHoles: readonly (readonly Point2[])[],
): (frame: PlaceFrame) => FloorFixtures[] {
  return (frame: PlaceFrame): FloorFixtures[] => {
    const m = citySolids();
    const labels: FloorFixtures["labels"] = [];
    for (const worldHole of worldHoles) {
      if (worldHole.length < 3) continue;
      const hole: Point2[] = worldHole.map(([wx, wz]) => {
        const [px, , pz] = toPlan(frame, [wx, 0, wz]);
        return [px - frame.x, pz - frame.z];
      });
      const area = Math.abs(ringArea(hole));
      if (area < 3) continue;
      let cx = 0, cz = 0;
      for (const [x, z] of hole) { cx += x / hole.length; cz += z / hole.length; }
      for (const [a, b, c] of earClip(hole)) {
        m.face([[a[0], 0.08, a[1]], [b[0], 0.08, b[1]], [c[0], 0.08, c[1]]], STONE, 0.96);
      }
      const inset = Math.min(0.62, Math.sqrt(area) * 0.16);
      const inner: Point2[] = hole.map(([x, z]) => {
        const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
        return [x + (dx / d) * inset, z + (dz / d) * inset];
      });
      const garden: Point2[] = inner.map(([x, z]) => [cx + (x - cx) * 0.72, cz + (z - cz) * 0.72]);
      for (const [a, b, c] of earClip(garden)) {
        m.face([[a[0], 0.12, a[1]], [b[0], 0.12, b[1]], [c[0], 0.12, c[1]]], GARDEN, 0.95);
      }
      const pr = Math.min(0.85, Math.sqrt(area) * 0.15);
      m.box(cx, 0.12, cz, pr * 2.1, 0.14, pr * 1.55, MARBLE);
      m.box(cx, 0.21, cz, pr * 1.7, 0.07, pr * 1.15, WATER);
      const colH = 1.05;
      const colR = Math.min(0.11, Math.max(0.065, Math.sqrt(area) * 0.015));
      for (let i = 0; i < inner.length; i++) {
        const a = inner[i]!, b = inner[(i + 1) % inner.length]!;
        const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 0.65) continue;
        const cols = Math.max(2, Math.min(6, Math.round(len / 1.15) + 1));
        for (let k = 0; k < cols; k++) {
          const t = k / (cols - 1);
          ancientColumn(m, a[0] + dx * t, 0.09, a[1] + dz * t, colR, colH, "tuscan", MARBLE, TRIM);
        }
      }
      labels.push({ name: "Peristyle Garden", at: [cx, 0.85, cz] });
    }
    return m.faces.length ? [{ faces: m.faces, labels }] : [];
  };
}
