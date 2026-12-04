// The near-camera detail of the Amsterdam map: a DetailSource (shared/three/detail-tiles.ts) over 48-unit tiles,
// each built on demand from the map parts it owns: platforms and rails, streets, then furniture, barriers and quays.
import type { AmsterdamMap } from "../layout/amsterdam-map-data.ts";
import { GROUND_Y, WATER_Y } from "../layout/amsterdam-map-levels.ts";
import type { DetailSource, TileBox } from "../../../shared/three/detail-tiles.ts";
import { BackdropSink } from "./amsterdam-backdrop-sink.ts";
import { DetailIndex, tileGrid } from "./amsterdam-detail-index.ts";
import { drawDetailRails } from "./amsterdam-detail-rails.ts";
import { drawDetailWays } from "./amsterdam-detail-streets.ts";
import { drawDetailFurniture } from "./amsterdam-detail-furniture.ts";

// Canvas pixels per unit (2.4 m) from which the detail draws.
export const DETAIL_FROM = 6;
// The highest anything reaches: the railway's catenary masts.
const CEILING = GROUND_Y + 3.6;

/** The detail tiles of the map. The index over the map is built on the first call that needs it. */
export function amsterdamDetail(map: AmsterdamMap): DetailSource {
  let built: DetailIndex | undefined;
  const index = (): DetailIndex => (built ??= new DetailIndex(map));
  const grid = tileGrid(map.bounds);
  return {
    from: DETAIL_FROM,
    columns: grid.columns,
    rows: grid.rows,
    floor: Math.min(GROUND_Y, WATER_Y),
    ceiling: CEILING,
    box: (column, row): TileBox => index().box(column, row),
    build(column, row) {
      const items = index().items(column, row), sink = new BackdropSink(1 << 16);
      drawDetailRails(sink, index(), items);
      drawDetailWays(sink, index(), items);
      drawDetailFurniture(sink, index(), items);
      return sink.result();
    },
  };
}
