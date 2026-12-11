// Ground-floor trade the bake reads from OpenStreetMap's points: a house holding a mapped shop, café, bar or
// pharmacy is drawn with a shopfront. Pure, over projected points.
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import type { Tags } from "./city-map-tags.ts";

export const tradeTags = (t: Tags): boolean =>
  ("shop" in t && t["shop"] !== "no" && t["shop"] !== "vacant") || /^(cafe|restaurant|bar|pub|fast_food|ice_cream|pharmacy)$/.test(t["amenity"] ?? "");

/** Whether a ring holds one of `points` (the trade points, projected), looked up by a grid of `cell` units. */
export function holdsTrade(points: readonly P[], cell = 20): (ring: readonly P[]) => boolean {
  const grid = new Map<string, P[]>();
  for (const p of points) {
    const k = Math.floor(p[0] / cell) + "," + Math.floor(p[1] / cell);
    grid.set(k, [...(grid.get(k) ?? []), p]);
  }
  return (ring) => {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    for (let gx = Math.floor(Math.min(...xs) / cell); gx <= Math.floor(Math.max(...xs) / cell); gx++)
      for (let gz = Math.floor(Math.min(...zs) / cell); gz <= Math.floor(Math.max(...zs) / cell); gz++)
        if ((grid.get(gx + "," + gz) ?? []).some((p) => pointInPolygon(p, ring))) return true;
    return false;
  };
}
