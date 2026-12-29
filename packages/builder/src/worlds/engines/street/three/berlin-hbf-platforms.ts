// The city map's long island platforms and outer tracks reach past the deck Berlin Hauptbahnhof draws for itself, so
// the ground tiles draw them. They keep spans of their own in each tile, and the view leaves these spans out while the
// station model, which has its own platforms and tracks, stands there.
import type { TileSpan, TrafficInstance } from "../../../shared/three/index.ts";
import { renderLook, type RenderLook } from "../../../core/index.ts";
import { hauptbahnhofRailSettle, hbfPlatformCovers, type RailSettle } from "../layout/berlin-hbf-tracks.ts";
import { findHauptbahnhof, hauptbahnhofFrame, hauptbahnhofInTrackDeck, type HbfFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { builtPlatform } from "./berlin-friedrichstrasse.ts";
import { hbfCurvePoint } from "./berlin-hbf-boards.ts";
import { HBF_LOWER_HALL } from "./berlin-hbf-glb.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";

// Above every building index of a map; trees use the negative keys. One tile never needs all of them.
const KEYS = Array.from({ length: 16 }, (_, i) => 2 ** 30 + i);
/** The model's deck in station metres: its west and east ends, and how far it reaches either side of the track curve. */
export const HBF_MODEL_DECK = { west: -231, east: 200, half: 37.5 } as const;
/** The model's hall in station metres: half its width, and its north and south glass fronts with the doors before them. */
const HBF_MODEL_HALL = { half: 27, north: -93, south: 70 } as const;

/** The glass roof over the model's tracks, in metres. */
const HBF_TRAIN_ROOF = { length: 321, half: 37 } as const;

/** How the ids of the people in the station's halls start. They stand on the model's floors, so they need the model. */
export const HBF_CROWD = "hub-hbf.w.";

const frames = new WeakMap<CityMap, HbfFrame | null>();

function stationFrame(map: CityMap): HbfFrame | null {
  let frame = frames.get(map);
  if (frame === undefined) {
    const building = map.city === "berlin" ? findHauptbahnhof(map) : undefined;
    frames.set(map, frame = building ? hauptbahnhofFrame(building) : null);
  }
  return frame;
}

/** Puts trains on the station model's own tracks where it is drawn: Berlin in the detailed look. */
export function stationRails(map: CityMap, look: RenderLook = map.city === "berlin" ? renderLook() : "current"): RailSettle | undefined {
  return look === "detailed" ? hauptbahnhofRailSettle(map) : undefined;
}

/** The platforms people get on and off at: the station model's own where it stands in for the mapped ones. */
export function stationPlatforms(map: CityMap): readonly MapCover[] {
  const mapped = map.cover.filter((c) => c.kind === "platform").map(builtPlatform);
  return stationRails(map) ? [...mapped.filter((c) => !hbfReplacesPlatform(map, c)), ...hbfPlatformCovers(map)] : mapped;
}

/** After dark the lamps under the station model's train roof light the cars that stand or run there; `glow` is how far the night has come. */
export function hbfLampLit(map: CityMap | undefined, cars: readonly TrafficInstance[], glow: number): readonly TrafficInstance[] {
  const frame = glow > 0.5 && map && stationRails(map) ? stationFrame(map) : null;
  return frame ? cars.map((car) => {
    const [s, t] = frame.fromWorld(car.at[0]!, car.at[2]!);
    return Math.abs(s * CITY_UNIT) < HBF_TRAIN_ROOF.length / 2 && Math.abs(t * CITY_UNIT - hbfCurvePoint(s * CITY_UNIT, 0)[1]) < HBF_TRAIN_ROOF.half ? { ...car, roomLight: 4 } : car;
  }) : cars;
}

/** The map whose birds and boats show: none while the station model's lower platforms are open, which lie below the street. */
export const hbfOpenAir = (map: CityMap | undefined, openId: string | undefined, floor: number | null | undefined): CityMap | undefined =>
  map && openId === "hauptbahnhof" && floor === 0 && stationRails(map) ? undefined : map;

/** Tells what must not show while the station model's lower platforms are open: all of the street that lies over them. */
export function hbfUnderStreet(map: CityMap | undefined, openId: string | undefined, floor: number | null | undefined): ((id: string, x: number, z: number) => boolean) | undefined {
  const frame = map && !hbfOpenAir(map, openId, floor) ? stationFrame(map) : null;
  if (!frame) return undefined;
  const [west, east, north, south] = HBF_LOWER_HALL.map((metres) => metres / CITY_UNIT) as [number, number, number, number];
  return (id, x, z) => {
    const [s, t] = frame.fromWorld(x, z);
    return s > west && s < east && t > north && t < south && !id.startsWith(HBF_CROWD);
  };
}

/** The vehicles that still show beside the open lower platforms: those out of `hidden` ground, and the ones that run below the street. */
export const clearOfOpenHall = <T extends { readonly at?: ArrayLike<number> | undefined; readonly underground?: boolean | undefined }>(
  vehicles: readonly T[], hidden: ReturnType<typeof hbfUnderStreet>): readonly T[] =>
  hidden ? vehicles.filter(({ at, underground }) => underground || !at || at[1]! < GROUND_Y - 0.5 || !hidden("", at[0]!, at[2]!)) : vehicles;

/** The tile span keys of the platforms and tracks the station model replaces. */
export const hbfReplacedKeys = (map: CityMap): readonly number[] => (stationFrame(map) ? KEYS : []);

/** True when a piece of elevated track at (x, z) lies on the station model's deck. */
export function hbfReplacesTrack(map: CityMap, x: number, z: number): boolean {
  const local = stationFrame(map)?.fromWorld(x, z);
  if (!local) return false;
  const s = local[0] * CITY_UNIT, [, middle] = hbfCurvePoint(s, 0), [, edge] = hbfCurvePoint(s, HBF_MODEL_DECK.half);
  return s >= HBF_MODEL_DECK.west && s <= HBF_MODEL_DECK.east && Math.abs(local[1] * CITY_UNIT - middle) <= edge - middle;
}

/** True when the station model's own platforms stand where the map draws `cover`. */
export const hbfReplacesPlatform = (map: CityMap, cover: MapCover): boolean =>
  !!stationFrame(map) && !!cover.rings[0]?.some(([x, z]) => hauptbahnhofInTrackDeck(map, x, z));

/** True when a piece of street furniture at (x, z) stands in the station model's hall, which has its own. */
export function hbfReplacesFurniture(map: CityMap, x: number, z: number): boolean {
  const local = stationFrame(map)?.fromWorld(x, z);
  if (!local) return false;
  const s = local[0] * CITY_UNIT, t = local[1] * CITY_UNIT;
  return Math.abs(s) <= HBF_MODEL_HALL.half && t >= HBF_MODEL_HALL.north && t <= HBF_MODEL_HALL.south;
}

/** Notes the vertices a tile took since float `from` as replaced by the station model. */
export function markHbfReplaced(spans: Map<number, TileSpan> | undefined, sink: BackdropSink, from: number, keys: readonly number[] = KEYS): void {
  if (!spans || sink.floats <= from) return;
  let last: number | undefined;
  for (const key of keys) {
    if (spans.has(key)) { last = key; continue; }
    const before = last === undefined ? undefined : spans.get(last)!;
    if (before && before[1] === from / 6) spans.set(last!, [before[0], sink.floats / 6, 0, 0]);
    else spans.set(key, [from / 6, sink.floats / 6, 0, 0]);
    return;
  }
}

/** Draws a piece of a tile, noted as replaced by the station model when `replaced`. */
export function drawHbfMarked(spans: Map<number, TileSpan> | undefined, sink: BackdropSink, replaced: boolean, draw: () => void, keys: readonly number[] = KEYS): void {
  const from = sink.floats, props = sink.props.length;
  draw();
  if (!replaced) return;
  markHbfReplaced(spans, sink, from, keys);
  for (const prop of sink.props.slice(props)) prop.building = keys[0]!;
}

/** The segments of rail line `n`, the ones the station model replaces apart from the rest. */
export function hbfTrackParts(index: DetailIndex, n: number, segments: readonly number[]): { replaced: boolean; part: readonly number[] }[] {
  const { map, railLines, railMapIndices } = index;
  if (!stationFrame(map) || !cityRailElevation(map).isElevatedRail(railMapIndices[n]!)) return [{ replaced: false, part: segments }];
  const under = segments.filter((i) => {
    const a = railLines[n]!.points[i]!, b = railLines[n]!.points[i + 1]!;
    return hbfReplacesTrack(map, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  });
  return [{ replaced: false, part: segments.filter((i) => !under.includes(i)) }, { replaced: true, part: under }].filter(({ part }) => part.length);
}
