// The measured stone landmarks of Berlin in the Detailed look (blender/build_gendarmenmarkt.py): where each stands and the
// mapped house it stands in for. From afar, and in every other look, the tiles keep their plain house.
import { renderLook } from "../../../core/index.ts";
import type { LandmarkGlbDraw } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";

export interface StoneModel {
  readonly owner: string;
  readonly file: string;
  /** The middle of its frame on the map, and how far it is turned. */
  readonly at: readonly [x: number, z: number];
  readonly yaw: number;
  /** The mapped buildings it replaces, by name. */
  readonly buildings: readonly string[];
}

export const STONE_MODELS: readonly StoneModel[] = [
  { owner: "franzoesischer-dom", file: "franzoesischer-dom-near", at: [-163.991, 194.989], yaw: -0.10456, buildings: ["Französischer Dom"] },
];
// The map lays the city a little smaller than the survey does.
const SCALE = 0.998 / CITY_UNIT;
// How far off a model is drawn, in map units.
const NEAR = 260;

const modelsOf = (city: string | undefined): readonly StoneModel[] => (city === "berlin" && renderLook() === "detailed" ? STONE_MODELS : []);

/** The stone landmarks the eye is near enough to. */
export function stoneGlbDraws(map: CityMap | null | undefined, camera: Pick<SceneCamera, "center" | "perspective">): readonly LandmarkGlbDraw[] {
  const eye = camera.perspective?.eye ?? camera.center;
  return modelsOf(map?.city).flatMap(({ owner, file, at: [x, z], yaw }) =>
    Math.hypot((eye[0] ?? 0) - x, (eye[2] ?? 0) - z) > NEAR ? [] : [{ id: file, owner, at: [x, 0, z] as const, yaw, scale: SCALE }]);
}

const replaced = new WeakMap<CityMap, ReadonlyMap<string, readonly number[]>>();

/** The mapped buildings the view leaves out of the tiles while the models that `ready` names stand. */
export function stoneReplacedKeys(map: CityMap | undefined, ready: (owner: string) => boolean): readonly number[] {
  const standing = modelsOf(map?.city).filter(({ owner }) => ready(owner));
  if (!map || !standing.length) return [];
  let own = replaced.get(map);
  if (!own) replaced.set(map, own = new Map(STONE_MODELS.map(({ owner, buildings }) =>
    [owner, map.buildings.filter(({ name }) => !!name && buildings.includes(name)).map(({ index }) => index)])));
  return standing.flatMap(({ owner }) => own.get(owner) ?? []);
}
