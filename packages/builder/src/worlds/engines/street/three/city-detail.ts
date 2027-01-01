// The near-camera detail of the Amsterdam map: the finest level of the backdrop's tiles (city-backdrop.ts), over
// 48-unit tiles, each built on demand from the map parts it owns: platforms and rails, the kerbs' faces, then
// furniture, barriers and quays as solids, the furniture of open red-light window rooms, and the paint on the roads in
// the ground's top layer.
import { drawAncientSites } from "./ancient-street-detail.ts";
import { doralDrawing } from "./doral-parts.ts";
import { GROUND_Y, WATER_Y } from "../layout/city-map-levels.ts";
import type { MapBox } from "../layout/city-map-data.ts";
import { hasStreetscapeDetail } from "../layout/city-streetscape.ts";
import { amsterdamStreetAssetMask, hasAmsterdamStreetAssets, amsterdamStreetAssetsPending, preloadAmsterdamStreetAssets, type TileBox, type TileData, type TileLevel, type TileSpan } from "../../../shared/three/index.ts";
import { requestStreetTile, streetDataEnabled } from "../layout/city-street-tiles.ts";
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { BackdropSink, FacadeSink, GroundSink } from "./city-backdrop-sink.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { TILE, type DetailIndex } from "./city-detail-index.ts";
import { RAILWAY_PLATFORM_Y } from "../layout/city-map-levels.ts";
import { amsterdamStationPaving } from "./amsterdam-station-platform.ts";
import { islandBallast } from "./berlin-station-track.ts";
import { isFriedrichstrasse, islandTrack } from "./berlin-friedrichstrasse.ts";
import { islandPaving } from "./berlin-platform-paving.ts";
import { drawDetailRails } from "./city-detail-rails.ts";
import { drawDetailWays } from "./city-detail-streets.ts";
import { drawDetailFurniture } from "./city-detail-furniture.ts";
import { drawStreetscapeDetail } from "./city-streetscape-detail.ts";
import { drawRedRoomFurniture } from "./red-room-furniture.ts";
import { surveyed, surveyPending } from "./city-survey.ts";
import { mapsWindowRooms } from "../layout/city-map-window-rooms.ts";

// Canvas pixels per unit (2.4 m) from which the detail draws.
export const DETAIL_FROM = 6;
// The highest a street-level mast reaches. An elevated viaduct deck sits above that.
const CEILING = GROUND_Y + 3.6;

/** What a city draws into each detail tile besides the map's parts: `box` gives the room it needs there (joined with
 *  the parts' box), `floor` and `ceiling` how low and high it reaches. */
export interface DetailExtra {
  draw(sink: BackdropSink, column: number, row: number, spans: Map<number, TileSpan>): void;
  drawInSteps?(sink: BackdropSink, column: number, row: number, spans: Map<number, TileSpan>): Generator<void>;
  box?(column: number, row: number): TileBox | null;
  floor?: number;
  ceiling?: number;
}

// Junctions' kerb returns belong to the map's own kerbs, which a surveyed tile does not draw.
const NOWHERE: MapBox = [Infinity, -Infinity, Infinity, -Infinity];

function* buildDetailTile(index: () => DetailIndex, extra: DetailExtra | undefined, column: number, row: number): WorkSteps<TileData> {
  const detail = index(), survey = surveyed(detail.map.city, column, row), all = detail.items(column, row), sink = new BackdropSink(1 << 16, detail.map.city);
  // Surveyed streets draw themselves, and the map only what the survey leaves over.
  const items = survey ? survey.drawing.restOf(detail, all, survey.tile) : all;
  // The paint joins the ground's layers, so on a hilly map it carries the ground's normals too (10 floats).
  const ground = new GroundSink(LAYERS, 1 << 14, detail.map.hasTerrain ? detail.map.groundNormal : undefined);
  const spans = new Map<number, TileSpan>();
  drawDetailRails(sink, detail, items, spans);
  yield;
  drawDetailWays(sink, ground, detail, survey ? { ...items, square: NOWHERE } : items);
  yield;
  if (survey) yield* survey.drawing.drawSurvey(sink, ground, detail, all, survey.tile);
  drawDetailFurniture(sink, ground, detail, items, spans);
  if (detail.map.city === "berlin") {
    for (const { line, segments } of items.rails) {
      if (islandTrack(detail.rails[line]!)) islandBallast(ground, detail.railLines[line]!, segments);
    }
    for (const cover of items.platforms) if (isFriedrichstrasse(detail.map.city, cover)) islandPaving(ground, cover);
  }
  for (const cover of items.platforms) amsterdamStationPaving(ground, detail.map, cover, RAILWAY_PLATFORM_Y);
  drawAncientSites(sink, detail, items);
  doralDrawing(detail.map.city)?.detail(sink, ground, detail, items, spans);
  if (mapsWindowRooms(detail.map)) drawRedRoomFurniture(sink, detail.map, items.square);
  yield;
  if (extra) {
    if (extra.drawInSteps) yield* extra.drawInSteps(sink, column, row, spans);
    else extra.draw(sink, column, row, spans);
  }
  const props = sink.props.length ? { props: sink.props } : {};
  const cars = sink.cars.length ? { cars: sink.cars } : {};
  if (hasStreetscapeDetail(detail.map.city)) {
    yield;
    const facades = new FacadeSink(1 << 14);
    drawStreetscapeDetail(sink, facades, detail, items);
    return { flats: sink.result(), ...props, ...cars, facades: facades.result(), ...ground.result(), ...(spans.size && { spans }) };
  }
  return { flats: sink.result(), ...props, ...cars, ...ground.result(), ...(spans.size && { spans }) };
}

/** The detail level over an index of the map, which `index` hands over once built. */
export function cityDetail(index: () => DetailIndex, ceiling = CEILING, extra?: DetailExtra, from = DETAIL_FROM): TileLevel {
  return {
    size: TILE,
    from,
    floor: Math.min(GROUND_Y, WATER_Y, extra?.floor ?? Infinity),
    ceiling: Math.max(ceiling, extra?.ceiling ?? -Infinity),
    box(column, row) {
      const { ways, rails, barriers, quays, furniture, platforms, box } = index().items(column, row);
      const own = ways.length + rails.length + barriers.length + quays.length + furniture.length + platforms.length ? box : null;
      const more = extra?.box?.(column, row) ?? null;
      return own && more ? [Math.min(own[0], more[0]), Math.max(own[1], more[1]), Math.min(own[2], more[2]), Math.max(own[3], more[3])] : own ?? more;
    },
    build: (column, row) => finishSteps(buildDetailTile(index, extra, column, row)),
    buildInSteps: (column, row) => buildDetailTile(index, extra, column, row),
    pending(column, row) {
      const city = index().map.city;
      if (!streetDataEnabled(city)) return surveyPending(city, column, row);
      const hasAssets = hasAmsterdamStreetAssets();
      if (!hasAssets) void preloadAmsterdamStreetAssets();
      const tilePending = requestStreetTile(city, column, row);
      return tilePending || (!hasAssets && amsterdamStreetAssetsPending());
    },
    drawnFrom() {
      const city = index().map.city;
      return streetDataEnabled(city) ? amsterdamStreetAssetMask() : undefined;
    },
  };
}
