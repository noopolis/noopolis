// Shared pure carriageway and track widths for real-city maps, used by both street detail drawing
// and map-aware transit stop clearance placement so layout and rendering stay in exact agreement.
import { CITY_UNIT } from "@noopolis/model";
import type { MapWay } from "./city-map-data.ts";
import { WAY_BRIDGE, WAY_CYCLE_LANE, WAY_ONEWAY, WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT, type WayKind } from "./city-map-format.ts";

/** Road kinds that carry motor traffic (buses, cars, service vehicles). */
export const DRIVABLE_WAYS: ReadonlySet<string> = new Set(["main", "street", "service", "busway"]);

/** Bridge deck widths between parapets, in scene units. */
export const DECK_WIDTHS: Record<WayKind, number> = {
  main: 3.2, busway: 2.2, street: 2.2, service: 1.4, pedestrian: 2.4, cycleway: 0.9, footway: 0.9, steps: 0.9,
};

/** Ways enriched by the bridge bake carry the measured width, even on a cycle or pedestrian crossing. */
export const deckWidth = (way: MapWay): number => way.bridge ? way.width ?? way.bridge.width ?? DECK_WIDTHS[way.kind] : DECK_WIDTHS[way.kind];

/** Drawn sidewalk width outside a carriageway kerb, in scene units. */
export const SIDEWALK_WIDTH = 0.72;
/** Cycle lane width drawn on each edge of a way with WAY_CYCLE_LANE. */
export const CYCLE_LANE_WIDTH = 0.62;
/** Half-width of a drawn tram concrete bed (1.4 m each side). */
export const TRAM_BED_HALF = 1.4 / CITY_UNIT;
/** Half-width of a drawn heavy railway ballast bed (2.8 m each side). */
export const RAIL_BALLAST_HALF = 2.8 / CITY_UNIT;

/** Drawn half-width of a mapped way in scene units (matching `wayProfile` in city-detail-streets). */
export function wayHalfWidth(way: MapWay): number {
  const { kind, flags } = way;
  const bridge = !!(flags & WAY_BRIDGE);
  const oneway = !!(flags & WAY_ONEWAY);
  const drivable = DRIVABLE_WAYS.has(kind);
  const lanes = way.lanes ?? (kind === "main" ? 2 : kind === "busway" && !oneway ? 2 : 1);
  const cycle = drivable && (flags & WAY_CYCLE_LANE) ? CYCLE_LANE_WIDTH : 0;
  const usual: Record<WayKind, number> = {
    main: lanes * 1.3, busway: lanes * 1.3, street: oneway ? 1.5 : 2.1, service: 1.3, pedestrian: 2.6,
    cycleway: oneway ? 0.85 : 1.1, footway: 0.75, steps: 0.8,
  };
  let width = way.width ?? usual[kind] + 2 * cycle;
  width = Math.max(0.6, Math.min(7, width));
  if (bridge) width = way.bridge && way.width ? way.width : Math.min(width, deckWidth(way) - 0.3);
  return width / 2;
}

/** Whether a mapped way draws sidewalks on its `side = +1` (OSM right, `segNormal`) and `side = -1` (OSM left) edges. */
export function waySidewalkKerbs(way: MapWay): readonly [boolean, boolean] {
  const { kind, flags } = way;
  if (!DRIVABLE_WAYS.has(kind) || (flags & WAY_BRIDGE)) return [false, false];
  const sides = flags & (WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT);
  if (sides) return [!!(flags & WAY_SIDEWALK_RIGHT), !!(flags & WAY_SIDEWALK_LEFT)];
  return kind === "main" || kind === "street" ? [true, true] : [false, false];
}
