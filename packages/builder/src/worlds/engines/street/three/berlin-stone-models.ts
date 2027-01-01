// The measured stone landmarks of Berlin in the Detailed look (blender/build_gendarmenmarkt.py): where each stands and the
// mapped house it stands in for. From afar, and in every other look, the tiles keep their plain house.
import { renderLook } from "../../../core/index.ts";
import type { LandmarkGlbDraw, Span } from "../../../shared/three/index.ts";
import type { Point2, SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import type { StreetBuilding } from "../layout/street-scene.ts";

/** A piece of ground in a model's own metres, east and north of its middle. */
type Rect = readonly [west: number, east: number, south: number, north: number];
/** Stairs leave a floor over one of its edges, `half` metres to each side of `middle`. */
interface Flight { readonly to: "east" | "north" | "south"; readonly middle: number; readonly half: number; readonly steps: number; readonly tread: number }
interface Porch { readonly floor: Rect; readonly high: number; readonly flight: Flight }

export interface StoneModel {
  readonly owner: string;
  readonly file: string;
  /** The middle of its frame on the map, and how far it is turned. */
  readonly at: readonly [x: number, z: number];
  readonly yaw: number;
  /** The mapped buildings it replaces, by name. */
  readonly buildings: readonly string[];
  /** The ground it covers, and the open floors people stand on. */
  readonly plan: readonly Rect[];
  readonly porches: readonly Porch[];
}

// The sizes of the model scripts: the two towers are one design, and the theatre's model has the monument before it.
const tower = { steps: 9, tread: .36, half: 6.35, middle: 0 };
const TOWER: Pick<StoneModel, "plan" | "porches"> = {
  plan: [[-13, 20.1, -12.9, 12.9], [-13, 12.9, -20.1, 20.1], [20, 22.9, -6.4, 6.4], [-6.4, 6.4, -22.9, 22.9]],
  porches: [
    { floor: [17.35, 20, -12.8, 12.8], high: 1.6, flight: { to: "east", ...tower } },
    { floor: [-12.8, 12.8, 17.35, 20], high: 1.6, flight: { to: "north", ...tower } },
    { floor: [-12.8, 12.8, -20, -17.35], high: 1.6, flight: { to: "south", ...tower } },
  ],
};
const THEATRE: Pick<StoneModel, "plan" | "porches"> = {
  plan: [[-26.5, 13.4, -41, 39.1], [-29.1, 23.2, -17, 15.6], [13, 23.2, -24.7, 23], [22, 38.7, -15, 13.8], [49.4, 59.6, -5.7, 4.5]],
  porches: [{ floor: [22.85, 29.9, -14.7, 13.5], high: 4.7, flight: { to: "east", middle: -.6, half: 11.35, steps: 27, tread: .33 } }],
};

export const STONE_MODELS: readonly StoneModel[] = [
  { owner: "franzoesischer-dom", file: "franzoesischer-dom-near", at: [-163.991, 194.989], yaw: -0.10456, buildings: ["Französischer Dom"], ...TOWER },
  { owner: "deutscher-dom", file: "deutscher-dom-near", at: [-156.168, 271.578], yaw: -0.10631, buildings: ["Deutscher Dom"], ...TOWER },
  { owner: "konzerthaus-berlin", file: "konzerthaus-near", at: [-179.312, 232.393], yaw: -0.09932, buildings: ["Konzerthaus Berlin"], ...THEATRE },
];
// The map lays the city a little smaller than the survey does.
const SCALE = 0.998 / CITY_UNIT;
// How far off a model is drawn, in map units.
const NEAR = 260;
// A model stands on the pavement, its lowest edge a finger deep in it.
const FOOT = WALK_Y - .01;

const modelsOf = (city: string | undefined): readonly StoneModel[] => (city === "berlin" && renderLook() === "detailed" ? STONE_MODELS : []);

/** A place on the map in a model's own metres, if it lies near the model. */
function own({ at, yaw }: StoneModel, [x, z]: Point2): Point2 | null {
  const a = (x - at[0]) / SCALE, b = (z - at[1]) / SCALE, c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.abs(a) > 60 || Math.abs(b) > 60 ? null : [a * c + b * s, a * s - b * c];
}
const within = ([u, v]: Point2, [west, east, south, north]: Rect, room = 0): boolean => u > west - room && u < east + room && v > south - room && v < north + room;

const covers = (model: StoneModel, place: Point2, room: number): boolean => {
  const at = own(model, place);
  return !!at && model.plan.some((rect) => within(at, rect, room));
};

/** Whether a place lies under a stone landmark, or within `room` metres of one. */
// Every step on the pavement asks this. Only a point inside a landmark needs the saved look.
export const underStone = (city: string, place: Point2, room = 0): boolean =>
  city === "berlin" && STONE_MODELS.some((model) => covers(model, place, room)) && renderLook() === "detailed";

/** How high over the ground a stone landmark's porch or stairs lie at a place, in map units. */
export function stoneFloor(city: string, place: Point2): number {
  for (const model of modelsOf(city)) {
    const at = own(model, place);
    if (!at) continue;
    for (const { floor, high, flight: { to, middle, half, steps, tread } } of model.porches) {
      if (within(at, floor)) return high * SCALE;
      const [u, v] = at, [out, along] = to === "east" ? [u - floor[1], v] : to === "north" ? [v - floor[3], u] : [floor[2] - v, u];
      const down = Math.floor(out / tread) + 1;
      if (out >= 0 && down < steps && Math.abs(along - middle) < half) return high * (1 - down / steps) * SCALE;
    }
  }
  return 0;
}

/** The stone landmarks the eye is near enough to, without the one whose house is `opened`. */
export function stoneGlbDraws(map: CityMap | null | undefined, camera: Pick<SceneCamera, "center" | "perspective">, opened?: { x: number; z: number }): readonly LandmarkGlbDraw[] {
  const eye = camera.perspective?.eye ?? camera.center;
  return modelsOf(map?.city).flatMap((model) => {
    const { owner, file, at: [x, z], yaw } = model;
    if (Math.hypot((eye[0] ?? 0) - x, (eye[2] ?? 0) - z) > NEAR || opened && covers(model, [opened.x, opened.z], 0)) return [];
    return [{ id: file, owner, at: [x, FOOT, z] as const, yaw, scale: SCALE }];
  });
}

const houses = new WeakMap<CityMap, ReadonlyMap<string, readonly number[]>>();

/** The mapped buildings the view leaves out of the tiles while the models that `ready` names stand: `partsOf` tells every
 *  part a building is drawn by. */
export function stoneReplacedKeys(map: CityMap | undefined, ready: (owner: string) => boolean, partsOf?: (building: number) => readonly number[]): readonly number[] {
  const standing = modelsOf(map?.city).filter(({ owner }) => ready(owner));
  if (!map || !standing.length) return [];
  let known = houses.get(map);
  if (!known) houses.set(map, known = new Map(STONE_MODELS.map(({ owner, buildings }) =>
    [owner, map.buildings.filter(({ name }) => !!name && buildings.includes(name)).map(({ index }) => index)])));
  return standing.flatMap(({ owner }) => known.get(owner) ?? []).flatMap((index) => partsOf?.(index) ?? [index, ...map.buildings[index]!.parts ?? []]);
}

type Placed = ReadonlyMap<string, Pick<StreetBuilding, "x" | "z" | "kind" | "shell">>;
const placed = new WeakMap<Placed, readonly (readonly [StoneModel, Pick<StreetBuilding, "shell">])[]>();

/** The same for the society's own buildings: the spans of the scene's mesh that the standing models take the place of. */
export function stoneReplacedSpans(city: string | undefined, buildings: Placed, ready: (owner: string) => boolean): readonly Span[] {
  const models = modelsOf(city);
  if (!models.length) return [];
  let known = placed.get(buildings);
  if (!known) placed.set(buildings, known = [...buildings.values()].flatMap((building) => {
    // The square before the theatre is a place too, its middle under the stairs.
    const model = building.kind === "park" ? undefined : models.find((stone) => covers(stone, [building.x, building.z], 0));
    return model ? [[model, building] as const] : [];
  }));
  return known.flatMap(([{ owner }, { shell: { first, end } }]): Span[] => first !== undefined && end !== undefined && end > first && ready(owner) ? [[first, end]] : []);
}
