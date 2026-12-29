// The authored station models of Berlin in the city's tiles and light: what each stands in for, and who stands in it.
import { renderLook } from "../../../core/index.ts";
import type { CityMesh, LandmarkGlbDraw, TileSpan, TrafficInstance } from "../../../shared/three/index.ts";
import type { Point2, SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { ALEXANDERPLATZ_MODEL } from "./berlin-alexanderplatz-model.ts";
import { FRIEDRICHSTRASSE_MODEL } from "./berlin-friedrichstrasse-model.ts";
import { drawHbfMarked } from "./berlin-hbf-platforms.ts";
import type { StationModel } from "./berlin-station-model.ts";
import type { Line } from "./city-detail-index.ts";

export const STATION_MODELS: readonly StationModel[] = [FRIEDRICHSTRASSE_MODEL, ALEXANDERPLATZ_MODEL];
// How far off a model is drawn, in map units.
const NEAR = 170;

/** The models of a city: those of Berlin, in the Detailed look only. */
const modelsOf = (city: string | undefined): readonly StationModel[] => (city === "berlin" && renderLook() === "detailed" ? STATION_MODELS : []);

/** What the view leaves out of the tiles while a model stands: the plain station, and the mapped buildings in its place. */
export function stationReplacedKeys(map: CityMap, model: StationModel): readonly number[] {
  let own = replaced.get(map);
  if (!own) replaced.set(map, own = new Map());
  let keys = own.get(model);
  if (!keys) own.set(model, keys = [...model.keys, ...map.buildings.filter((building) => map.city === "berlin" && model.building(building)).map(({ index }) => index)]);
  return keys;
}
const replaced = new WeakMap<CityMap, Map<StationModel, readonly number[]>>();

/** The keys of every model that `ready` tells to stand. */
export const stationsReplacedKeys = (map: CityMap | undefined, ready: (owner: string) => boolean): readonly number[] =>
  map ? modelsOf(map.city).filter(({ owner }) => ready(owner)).flatMap((model) => stationReplacedKeys(map, model)) : [];

type Eye = Pick<SceneCamera, "center" | "w" | "perspective">;

/** The models the eye is near enough to. */
export function stationGlbDraws(map: CityMap | null | undefined, camera: Eye): readonly LandmarkGlbDraw[] {
  const eye = camera.perspective?.eye ?? camera.center;
  return modelsOf(map?.city).flatMap(({ owner, file, point, yaw }) => {
    const at = point(0, 0, 0);
    return Math.hypot((eye[0] ?? 0) - at[0], (eye[2] ?? 0) - at[2]) > NEAR ? [] : [{ id: file, owner, at, yaw, scale: 1 / CITY_UNIT, hall: true }];
  });
}

/** The model whose hall a mapped platform lies in, in any look. */
export const hallPlatform = (city: string, cover: MapCover): StationModel | undefined => (city === "berlin" ? STATION_MODELS.find((model) => model.platform(cover)) : undefined);

/** Draws a piece of a tile that `model` stands in for, if any does. */
export const drawUnlessModel = (spans: Map<number, TileSpan> | undefined, sink: BackdropSink, model: StationModel | undefined, draw: () => void): void =>
  drawHbfMarked(spans, sink, !!model && renderLook() === "detailed", draw, model?.keys);

/** The model between whose ground floor walls a place lies. */
export const inBase = (city: string, p: Point2): StationModel | undefined => modelsOf(city).find((model) => model.base(...model.frame(p)));

// The part of a ring on one side of a line across the station: up to `at`, or from there on.
function cut(model: StationModel, ring: readonly Point2[], at: number, upTo: boolean): Point2[] {
  const out: Point2[] = [], over = (p: Point2): number => (model.frame(p)[0] - at) * (upTo ? -1 : 1);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!, a = over(p), b = over(q), t = a / (a - b);
    if (a >= 0) out.push(p);
    if ((a < 0) !== (b < 0)) out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  });
  return out;
}

/** The model on whose platforms and tracks a place lies. */
export const inHall = (city: string, p: Point2): StationModel | undefined => modelsOf(city).find(({ frame, reach }) => {
  const [u, v] = frame(p);
  return u >= reach.west && u <= reach.east && v > reach.north && v < reach.south;
});

/** A platform's outline with points of its own where the hall ends. */
export const atHallEnds = (city: string, ring: readonly Point2[]): readonly Point2[] => modelsOf(city).reduce((outline, { frame, reach }) =>
  outline.flatMap((p, i) => {
    const q = outline[(i + 1) % outline.length]!, a = frame(p), b = frame(q);
    if ([a, b].every(([, v]) => v < reach.north || v > reach.south)) return [p];
    const cuts = [reach.west, reach.east].map((at) => (at - a[0]) / (b[0] - a[0])).filter((t) => t > 1e-6 && t < 1 - 1e-6).sort((s, t) => s - t);
    return [p, ...cuts.map((t): Point2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])];
  }), ring);

/** A platform in its pieces: the one a model stands in for, and what reaches out of the hall. */
export function hallParts(city: string, cover: MapCover): readonly { cover: MapCover; inside: StationModel | undefined }[] {
  const model = modelsOf(city).find((each) => each.platform(cover));
  if (!model) return [{ cover, inside: undefined }];
  const [outer, ...holes] = cover.rings as [Point2[], ...Point2[][]], { west, east } = model.reach;
  const ends = [cut(model, outer, west, true), cut(model, outer, east, false)].filter((ring) => ring.length > 2);
  return [{ cover: { ...cover, rings: [cut(model, cut(model, outer, west, false), east, true), ...holes] }, inside: model },
    ...ends.map((ring) => ({ cover: { ...cover, rings: [ring] }, inside: undefined }))];
}

/** The segments of a railway line, those on the tracks of a model apart from the rest. */
export function hallTrackParts(map: CityMap, line: Line, segments: readonly number[]): readonly { inside: StationModel | undefined; part: readonly number[] }[] {
  const parts = new Map<StationModel | undefined, number[]>([[undefined, []]]);
  for (const i of segments) {
    const at = inHall(map.city, line.points[i]!), model = at && inHall(map.city, line.points[i + 1]!) === at ? at : undefined;
    parts.set(model, [...(parts.get(model) ?? []), i]);
  }
  return [...parts].map(([inside, part]) => ({ inside, part })).filter(({ part }) => part.length);
}

// The room light flag of a body indoors (traffic-models.ts), and the levels of riders and roof above the rails, in metres.
const INDOORS = 4, LOW = -1, HIGH = 9;

/** Whether something stands or runs under the roof of a model. */
export function underStationRoof(city: string | undefined, at: ArrayLike<number>): boolean {
  const h = (at[1]! - VIADUCT_TRACK_Y) * CITY_UNIT;
  return city === "berlin" && h >= LOW && h <= HIGH && STATION_MODELS.some(({ frame, roof }) => roof(...frame([at[0]!, at[2]!])));
}

const calm = new WeakMap<CityMesh, CityMesh>();
// The strongest blue a lit letter can carry: past it the shader takes the ink for car paint, and white letters turn yellow.
const LIT_BLUE = 1.45;

/** A sign or screen whose brightest letters stay white: the same colours, no stronger than a lit letter can be. */
export function calmLetters(mesh: CityMesh): CityMesh {
  let copy = calm.get(mesh);
  if (copy) return copy;
  const vertices = mesh.vertices.slice();
  for (let i = 5; i < vertices.length; i += 6) {
    const blue = -3 - vertices[i]!;
    if (blue <= LIT_BLUE) continue;
    vertices[i - 2]! *= LIT_BLUE / blue;
    vertices[i - 1]! *= LIT_BLUE / blue;
    vertices[i] = -3 - LIT_BLUE;
  }
  copy = Object.create(mesh, { vertices: { value: vertices }, packedVertices: { value: undefined } }) as CityMesh;
  calm.set(mesh, copy);
  return copy;
}

/** Trains in a hall stand in its own light at any hour, and people once the night `glow` has begun. */
export function lightStations(items: TrafficInstance[], map: CityMap | undefined, glow: number): TrafficInstance[] {
  if (!modelsOf(map?.city).length) return items;
  for (const item of items) {
    if ((glow <= 0 && item.mode === "walk") || !underStationRoof(map?.city, item.at)) continue;
    item.roomLight = (item.roomLight ?? 0) | INDOORS;
    if (item.mode === "boat" && item.mesh) item.mesh = calmLetters(item.mesh);
  }
  return items;
}
