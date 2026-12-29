// The authored inside of Friedrichstraße station with its baked light (Detailed look only). The tiles keep a plain station
// of the same shapes for far away and for a file that does not come; the view leaves that out while the model stands.
import { renderLook } from "../../../core/index.ts";
import type { CityMesh, LandmarkGlbDraw, TileSpan, TrafficInstance } from "../../../shared/three/index.ts";
import type { Point2, SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import type { BackdropSink } from "./city-backdrop-sink.ts";
import { drawHbfMarked } from "./berlin-hbf-platforms.ts";
import { stationFrame, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import type { Line } from "./city-detail-index.ts";
import { FRAMES, shedFrame, shedLines } from "./berlin-station-shed.ts";

export const FRIEDRICHSTRASSE_HALL = "berlin-friedrichstrasse-near";
/** Who the model belongs to, among the models of a frame. */
export const FRIEDRICHSTRASSE = "berlin-friedrichstrasse";

// How far off the model is drawn, in map units.
const NEAR = 170;
/** The tile span keys of what the model stands in for: past those of the Hauptbahnhof. */
export const FRIEDRICHSTRASSE_KEYS: readonly number[] = Array.from({ length: 32 }, (_, i) => 2 ** 30 + 32 + i);

/** What the view leaves out of the tiles while the model stands: the plain station, and the mapped ground floor below it. */
export function friedrichstrasseReplacedKeys(map: CityMap): readonly number[] {
  let keys = replaced.get(map);
  if (!keys) replaced.set(map, keys = [...FRIEDRICHSTRASSE_KEYS, ...map.buildings.filter(({ name }) => map.city === "berlin" && name === "S Friedrichstraße").map(({ index }) => index)]);
  return keys;
}
const replaced = new WeakMap<CityMap, readonly number[]>();

type Eye = Pick<SceneCamera, "center" | "w" | "perspective">;

/** The model while the eye is near enough, in the Detailed look of Berlin only. */
export function friedrichstrasseGlbDraws(map: CityMap | null | undefined, camera: Eye): readonly LandmarkGlbDraw[] {
  if (map?.city !== "berlin" || renderLook() !== "detailed") return [];
  const eye = camera.perspective?.eye ?? camera.center, at = stationPoint(0, 0, 0);
  if (Math.hypot((eye[0] ?? 0) - at[0], (eye[2] ?? 0) - at[2]) > NEAR) return [];
  return [{ id: FRIEDRICHSTRASSE_HALL, owner: FRIEDRICHSTRASSE, at, yaw: stationYaw, scale: 1 / CITY_UNIT, hall: true }];
}

/** Whether a mapped platform is one of the three under the station's roof. */
export function hallPlatform(city: string, { name, box }: MapCover): boolean {
  if (city !== "berlin" || (name !== "Friedrichstraße" && name !== "Berlin Friedrichstraße")) return false;
  const [u, v] = stationFrame([(box[0] + box[1]) / 2, (box[2] + box[3]) / 2]);
  return Math.abs(u) < 80 && v > 0 && v < 50;
}

/** Draws a piece of a tile that the model stands in for, when it `replaces` it. */
export const drawUnlessModel = (spans: Map<number, TileSpan> | undefined, sink: BackdropSink, replaces: boolean, draw: () => void): void =>
  drawHbfMarked(spans, sink, replaces && renderLook() === "detailed", draw, FRIEDRICHSTRASSE_KEYS);

/** How far the model's platforms and tracks reach along the station, in metres. */
export const HALL_REACH = { west: -92, east: 84 } as const;

/** Whether a place lies between the ground floor walls of the model, which hide what carries the tracks there. */
export function inBase(city: string, p: Point2): boolean {
  if (city !== "berlin" || renderLook() !== "detailed") return false;
  const [u, v] = stationFrame(p), [north, , south] = shedLines(u), ends = [0, FRAMES - 1].map((i) => {
    const [a, , b] = shedFrame(i);
    return a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]);
  });
  return v > north - 0.5 && v < south + 0.8 && u > ends[0]! && u < ends[1]!;
}

// The part of a ring on one side of a line across the station: up to `at`, or from there on.
function cut(ring: readonly Point2[], at: number, upTo: boolean): Point2[] {
  const out: Point2[] = [], over = (p: Point2): number => (stationFrame(p)[0] - at) * (upTo ? -1 : 1);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length]!, a = over(p), b = over(q), t = a / (a - b);
    if (a >= 0) out.push(p);
    if ((a < 0) !== (b < 0)) out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  });
  return out;
}

/** Whether a place lies on the platforms and tracks of the model. */
export function inHall(city: string, p: Point2): boolean {
  if (city !== "berlin" || renderLook() !== "detailed") return false;
  const [u, v] = stationFrame(p);
  return u >= HALL_REACH.west && u <= HALL_REACH.east && v > -4 && v < 54;
}

/** A platform's outline with points of its own where the hall ends. */
export function atHallEnds(city: string, ring: readonly Point2[]): readonly Point2[] {
  if (city !== "berlin" || renderLook() !== "detailed") return ring;
  return ring.flatMap((p, i) => {
    const q = ring[(i + 1) % ring.length]!, a = stationFrame(p), b = stationFrame(q);
    if ([a, b].every(([, v]) => v < -4 || v > 54)) return [p];
    const cuts = [HALL_REACH.west, HALL_REACH.east].map((at) => (at - a[0]) / (b[0] - a[0])).filter((t) => t > 1e-6 && t < 1 - 1e-6).sort((s, t) => s - t);
    return [p, ...cuts.map((t): Point2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])];
  });
}

/** A platform in its pieces: the one the model stands in for, and what reaches out of the hall. */
export function hallParts(city: string, cover: MapCover): readonly { cover: MapCover; inside: boolean }[] {
  if (renderLook() !== "detailed" || !hallPlatform(city, cover)) return [{ cover, inside: false }];
  const [outer, ...holes] = cover.rings as [Point2[], ...Point2[][]], { west, east } = HALL_REACH;
  const ends = [cut(outer, west, true), cut(outer, east, false)].filter((ring) => ring.length > 2);
  return [{ cover: { ...cover, rings: [cut(cut(outer, west, false), east, true), ...holes] }, inside: true },
    ...ends.map((ring) => ({ cover: { ...cover, rings: [ring] }, inside: false }))];
}

/** The segments of a railway line, those on the model's own tracks apart from the rest. */
export function hallTrackParts(map: CityMap, line: Line, segments: readonly number[]): readonly { inside: boolean; part: readonly number[] }[] {
  if (map.city !== "berlin" || renderLook() !== "detailed") return [{ inside: false, part: segments }];
  const inside = segments.filter((i) => inHall(map.city, line.points[i]!) && inHall(map.city, line.points[i + 1]!));
  return [{ inside: false, part: segments.filter((i) => !inside.includes(i)) }, { inside: true, part: inside }].filter(({ part }) => part.length);
}

// The room light flag of a body indoors (traffic-models.ts), and the levels of riders and roof above the rails, in metres.
const INDOORS = 4, LOW = -1, HIGH = 9;

/** Whether something stands or runs under the station's roof. */
export function underFriedrichstrasseRoof(at: ArrayLike<number>): boolean {
  const h = (at[1]! - VIADUCT_TRACK_Y) * CITY_UNIT, [u, v] = stationFrame([at[0]!, at[2]!]);
  if (h < LOW || h > HIGH || u < shedFrame(0)[2][0] || u > shedFrame(FRAMES - 1)[2][0]) return false;
  const [north, , south] = shedLines(u);
  return v > north && v < south;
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

/** Trains in the hall stand in its own light at any hour, and people once the night `glow` has begun. */
export function lightFriedrichstrasse(items: TrafficInstance[], map: CityMap | undefined, glow: number): TrafficInstance[] {
  if (map?.city !== "berlin" || renderLook() !== "detailed") return items;
  for (const item of items) {
    if ((glow <= 0 && item.mode === "walk") || !underFriedrichstrasseRoof(item.at)) continue;
    item.roomLight = (item.roomLight ?? 0) | INDOORS;
    if (item.mode === "boat" && item.mesh) item.mesh = calmLetters(item.mesh);
  }
  return items;
}
