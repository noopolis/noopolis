// The near-camera detail of the Amsterdam map: the finest level of the backdrop's tiles (city-backdrop.ts), over
// 48-unit tiles, each built on demand from the map parts it owns: platforms and rails, the kerbs' faces, then
// furniture, barriers and quays as solids, and the paint on the roads in the ground's top layer.
import { GROUND_Y, VIADUCT_TRACK_Y, WATER_Y } from "../layout/city-map-levels.ts";
import { WAY_BRIDGE } from "../layout/city-map-format.ts";
import { cityStreetscape, hasStreetscapeDetail } from "../layout/city-streetscape.ts";
import type { TileLevel, TileSpan } from "../../../shared/three/map-tiles.ts";
import { BackdropSink, FacadeSink, GroundSink } from "./city-backdrop-sink.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { TILE, type DetailIndex } from "./city-detail-index.ts";
import { drawDetailRails } from "./city-detail-rails.ts";
import { drawDetailWays } from "./city-detail-streets.ts";
import { drawDetailFurniture } from "./city-detail-furniture.ts";
import { drawStreetscapeDetail } from "./city-streetscape-detail.ts";

// Canvas pixels per unit (2.4 m) from which the detail draws.
export const DETAIL_FROM = 6;
// The highest a street-level mast reaches. An elevated viaduct deck sits above that.
const CEILING = GROUND_Y + 3.6;

/** The detail level over an index of the map, which `index` hands over once built. */
function detailCeiling(index: () => DetailIndex, ceiling: number | undefined): number {
  if (ceiling !== undefined) return ceiling;
  const map = index().map;
  const elevated = !!cityStreetscape(map.city)?.viaductShops?.length
    || map.rails.some((rail) => rail.kind === "rail" && (rail.flags & WAY_BRIDGE));
  const base = elevated ? Math.max(CEILING, VIADUCT_TRACK_Y + 4) : CEILING;
  return base + map.maxGroundOffset;
}

export function cityDetail(
  index: () => DetailIndex,
  ceiling?: number,
  extra?: (sink: BackdropSink, column: number, row: number, spans: Map<number, TileSpan>) => void,
): TileLevel {
  const resolvedCeiling = detailCeiling(index, ceiling);
  return {
    size: TILE,
    from: DETAIL_FROM,
    floor: Math.min(GROUND_Y, WATER_Y),
    ceiling: resolvedCeiling,
    box(column, row) {
      const { ways, rails, barriers, quays, furniture, platforms, box } = index().items(column, row);
      return ways.length + rails.length + barriers.length + quays.length + furniture.length + platforms.length ? box : null;
    },
    build(column, row) {
      const detail = index(), items = detail.items(column, row), sink = new BackdropSink(1 << 16);
      // The paint joins the ground's layers, so on a hilly map it carries the ground's normals too (10 floats).
      const ground = new GroundSink(LAYERS, 1 << 14, detail.map.hasTerrain ? detail.map.groundNormal : undefined);
      drawDetailRails(sink, detail, items);
      drawDetailWays(sink, ground, detail, items);
      drawDetailFurniture(sink, ground, detail, items);
      const spans = extra ? new Map<number, TileSpan>() : undefined;
      if (extra && spans) extra(sink, column, row, spans);
      if (hasStreetscapeDetail(detail.map.city)) {
        const facades = new FacadeSink(1 << 14);
        drawStreetscapeDetail(sink, facades, detail, items);
        return { flats: sink.result(), facades: facades.result(), ...ground.result(), ...(spans?.size && { spans }) };
      }
      return { flats: sink.result(), ...ground.result(), ...(spans?.size && { spans }) };
    },
  };
}
