// Keep only the distances where fixed objects intrude into a vehicle's path.
// The worker can reject a location without needing the city's map.
import type { CityMap } from "./city-map-data.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import type { ViewRoadRoute } from "./street-traffic-routes.ts";

// Half the widest van (1.01 m), a post or trunk (0.18 m) and 0.13 m clearance.
const CELL = 12, margin = .55, overhang = 1.35;
const key = (x: number, z: number) => x * 65536 + z;
export function roadsideObstacles(routes: readonly ViewRoadRoute[], map: CityMap): Record<number, number[]> {
  const space = stopClearanceIndex(map);
  const cells = new Map<number, (readonly number[])[]>(), result: Record<number, number[]> = {};
  const add = (point: readonly number[]) => {
    const k = key(Math.floor(point[0]! / CELL), Math.floor(point[1]! / CELL));
    const list = cells.get(k);
    if (list) list.push(point); else cells.set(k, [point]);
  };
  map.trees.forEach(add);
  for (const f of map.furniture) if (f.kind === "lamp" || f.kind === "signals" || f.kind === "bollard") add(f.at);
  for (const { index, points, cumLen, headings } of routes) {
    const blocked = new Set<number>();
    for (let n = 1; n < cumLen.length; n++) {
      const k = n * 2, x = points[k - 2]!, z = points[k - 1]!, u = points[k]!, v = points[k + 1]!;
      const dx = u - x, dz = v - z, d = dx * dx + dz * dz;
      if (!d) continue;
      const length = Math.sqrt(d), normal = margin / length;
      for (let t = 0; t < length; t += 1) {
        const px = x + dx * t / length, pz = z + dz * t / length;
        if (space.inGroundBuilding(px + dz * normal, pz - dx * normal) ||
            space.inGroundBuilding(px - dz * normal, pz + dx * normal) || space.inGroundBuilding(px, pz))
          blocked.add(Math.round(cumLen[n - 1]! + t));
      }
      // At a bend the front and back corners of a van sweep outside the centre line.
      const h = headings?.[n], c = Math.cos(h ?? 0), s = Math.sin(h ?? 0);
      const reach = margin + overhang;
      for (let a = Math.floor((Math.min(x, u) - reach) / CELL); a <= (Math.max(x, u) + reach) / CELL; a++) {
        for (let b = Math.floor((Math.min(z, v) - reach) / CELL); b <= (Math.max(z, v) + reach) / CELL; b++) {
          const list = cells.get(key(a, b));
          if (!list) continue;
          for (const p of list) {
            const px = p[0]! - x, pz = p[1]! - z, f = Math.max(0, Math.min(1, (px * dx + pz * dz) / d));
            const ox = p[0]! - u, oz = p[1]! - v;
            if (h !== undefined && Math.abs(ox * c + oz * s) < overhang && Math.abs(oz * c - ox * s) < margin)
              blocked.add(Math.round(cumLen[n]!));
            if ((px - dx * f) ** 2 + (pz - dz * f) ** 2 < margin ** 2)
              blocked.add(Math.round(cumLen[n - 1]! + f * length));
          }
        }
      }
    }
    if (blocked.size) result[index] = [...blocked].sort((a, b) => a - b);
  }
  return result;
}
