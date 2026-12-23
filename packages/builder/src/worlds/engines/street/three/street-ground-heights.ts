// The height of the drawn ground anywhere on a map, read from the ground tiles themselves: the street bake stands
// cars, bicycles and posts on it, and the full-area test measures the air under them with it.
import type { TileLevel, TileSource } from "../../../shared/three/index.ts";
import { DETAIL_FROM } from "./city-detail.ts";
import { Layer } from "./city-ground-layers.ts";

const CELL = 4;
type Triangle = readonly [layer: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number];

/** The level that draws the streets close up. Other levels can come after it (a city's photo fronts). */
export const nearLevel = (tiles: TileSource): TileLevel => tiles.levels.findLast((level) => level.from === DETAIL_FROM)!;

/** Gives the height of the topmost ground layer at a point, or undefined over water and where none is drawn. */
export function groundHeights(tiles: TileSource): (x: number, z: number) => number | undefined {
  while (tiles.prepare && !tiles.prepare());
  // The far ground and the near tiles each draw part of it; one tile can draw past its own edge (the land is one shape).
  const cells = new Map<string, Triangle[]>();
  for (const level of [tiles.levels[0]!, nearLevel(tiles)]) {
    for (let row = 0; row < Math.ceil(tiles.depth / level.size); row++) for (let column = 0; column < Math.ceil(tiles.width / level.size); column++) {
      const { ground: v, layers } = level.box(column, row) ? level.build(column, row) : {};
      if (!v || !layers?.length) continue;
      const stride = v.length / layers.at(-1)!;
      for (let layer = 0; layer < Math.min(Layer.paint, layers.length - 1); layer++) for (let i = layers[layer]!; i < layers[layer + 1]!; i += 3) {
        const [a, b, c] = [i * stride, (i + 1) * stride, (i + 2) * stride] as const;
        const t: Triangle = [layer, v[a]!, v[a + 1]!, v[a + 2]!, v[b]!, v[b + 1]!, v[b + 2]!, v[c]!, v[c + 1]!, v[c + 2]!];
        for (let ix = Math.floor(Math.min(t[1], t[4], t[7]) / CELL); ix <= Math.floor(Math.max(t[1], t[4], t[7]) / CELL); ix++)
          for (let iz = Math.floor(Math.min(t[3], t[6], t[9]) / CELL); iz <= Math.floor(Math.max(t[3], t[6], t[9]) / CELL); iz++) {
            const at = `${ix}_${iz}`, list = cells.get(at);
            if (list) list.push(t); else cells.set(at, [t]);
          }
      }
    }
  }
  return (x, z) => {
    let top = -1, height: number | undefined;
    for (const [layer, ax, ay, az, bx, by, bz, cx, cy, cz] of cells.get(`${Math.floor(x / CELL)}_${Math.floor(z / CELL)}`) ?? []) {
      if (layer < top) continue;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      top = layer;
      height = u * ay + w * by + (1 - u - w) * cy;
    }
    return top === Layer.water ? undefined : height;
  };
}
