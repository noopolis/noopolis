// The near-camera detail of the Amsterdam map: the finest level of the backdrop's tiles (amsterdam-backdrop.ts), over
// 48-unit tiles, each built on demand from the map parts it owns: platforms and rails, the kerbs' faces, then
// furniture, barriers and quays as solids, and the paint on the roads in the ground's top layer.
import { GROUND_Y, WATER_Y } from "../layout/amsterdam-map-levels.ts";
import type { TileLevel } from "../../../shared/three/map-tiles.ts";
import { BackdropSink, GroundSink } from "./amsterdam-backdrop-sink.ts";
import { LAYERS } from "./amsterdam-ground-layers.ts";
import { TILE, type DetailIndex } from "./amsterdam-detail-index.ts";
import { drawDetailRails } from "./amsterdam-detail-rails.ts";
import { drawDetailWays } from "./amsterdam-detail-streets.ts";
import { drawDetailFurniture } from "./amsterdam-detail-furniture.ts";

// Canvas pixels per unit (2.4 m) from which the detail draws.
export const DETAIL_FROM = 6;
// The highest anything reaches: the railway's catenary masts.
const CEILING = GROUND_Y + 3.6;

/** The detail level over an index of the map, which `index` hands over once built. */
export function amsterdamDetail(index: () => DetailIndex): TileLevel {
  return {
    size: TILE,
    from: DETAIL_FROM,
    floor: Math.min(GROUND_Y, WATER_Y),
    ceiling: CEILING,
    box(column, row) {
      const { ways, rails, barriers, quays, furniture, platforms, box } = index().items(column, row);
      return ways.length + rails.length + barriers.length + quays.length + furniture.length + platforms.length ? box : null;
    },
    build(column, row) {
      const detail = index(), items = detail.items(column, row), sink = new BackdropSink(1 << 16), ground = new GroundSink(LAYERS);
      drawDetailRails(sink, detail, items);
      drawDetailWays(sink, ground, detail, items);
      drawDetailFurniture(sink, ground, detail, items);
      return { flats: sink.result(), ...ground.result() };
    },
  };
}
