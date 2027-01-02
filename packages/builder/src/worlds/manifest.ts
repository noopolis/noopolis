// The world engines, and the DOM side of the worlds feature. Code outside worlds/ imports only this
// file and contract/index.ts. Each registry skin names one of these engines (look.engine).
import type { EngineId, WorldEngine, QualityTier } from "./core/index.ts";
import { buildingEngine } from "./engines/building/index.ts";
import { hierarchyEngine, LandmarkMeshes } from "./engines/hierarchy/index.ts";
import {
  streetEngine, createFinderMap as finderMap, drawnNeighborhoodMesh, civicPortrait,
} from "./engines/street/index.ts";
import {
  createMountScene, type MountScene, type MountSceneInSteps, createSceneThumbnail, type SceneThumbnail,
} from "./host/index.ts";
import { sceneCamera } from "./shared/layout/index.ts";
import type { CityLayout } from "./shared/layout/index.ts";
import type { CityMesh } from "./shared/three/index.ts";
import {
  placeAt as pickPlace, drawRobotAvatar as paintRobotAvatar, drawRobotAvatars as paintRobotAvatars,
} from "./shared/view/index.ts";
// The lockdown rumor cutaway, painted on a 2D canvas over the world view (workbench/rumor).
export { drawRumorMoment } from "./shared/view/index.ts";
import { modelPortrait as portrait, qualityProfile, resolutionScale } from "./shared/three/index.ts";
import type { BodyLookId, PlaceModel } from "@noopolis/model";
import { renderLook, type RenderLook } from "./core/index.ts";

export const worldEngines = {
  street: streetEngine,
  building: buildingEngine,
  hierarchy: hierarchyEngine,
} as const satisfies Record<EngineId, WorldEngine>;

// Mounts the engine that draws the focused branch of a project into the world pane.
// mountSceneInSteps yields to the page between the engine's steps; the world draws in the last one.
export type { MountedScene, MountScene, MountSceneInSteps, SceneActions, SceneUi } from "./host/index.ts";
export const { mountScene, mountSceneInSteps }: { mountScene: MountScene; mountSceneInSteps: MountSceneInSteps } = createMountScene(worldEngines);

// A data URL of a project drawn in one skin (or cover kind), cached per project and architecture.
export const sceneThumbnail: SceneThumbnail = createSceneThumbnail(worldEngines);

// Portraits of the world's own models for cards outside the world: a robot, two robots, a vehicle of a
// transport kind in an art set, a group landmark in a group colour, or a civic building model. "" when the browser has no WebGL.
export type ModelArt =
  | { kind: "robot"; id: string }
  | { kind: "pair"; ids: readonly [string, string] }
  | { kind: "vehicle"; mode: string; architecture?: string | undefined }
  | { kind: "look"; look: BodyLookId; id?: string }
  | { kind: "landmark"; model: string; color?: string | undefined }
  | { kind: "place"; model: PlaceModel };
export function modelPortrait(art: ModelArt, size?: number): string {
  if (art.kind === "place") return portrait({ kind: "object", key: "place/" + art.model, build: () => civicPortrait(art.model) }, size);
  if (art.kind !== "landmark") return portrait(art, size);
  return portrait({ kind: "object", key: art.model + "/" + (art.color ?? ""), build: () => new LandmarkMeshes().create(art.model, art.color) }, size);
}

// The display tier worlds draw at now and the dynamic resolution scale (1 at full resolution).
export function displayQuality(): { tier: QualityTier; scale: number } {
  return { tier: qualityProfile().tier, scale: resolutionScale() };
}

// The visual look worlds draw with now ("current", "detailed", or "pixel").
export function displayLook(): RenderLook {
  return renderLook();
}

// Robot portraits for every canvas[data-robot] below a root, or for one canvas.
export const drawRobotAvatars: typeof paintRobotAvatars = paintRobotAvatars;
// A real-map layout's map data, which a world waits for before it mounts.
export { loadStreetData, streetDataReady } from "./contract/index.ts";
export const drawRobotAvatar: typeof paintRobotAvatar = paintRobotAvatar;

// The street finder's atlas, used by the placement dialog.
export type { FinderMap } from "./engines/street/index.ts";
export const createFinderMap: typeof finderMap = finderMap;

// Screen geometry of the street engine, for browser tests that click on a drawn place.
export const streetMesh: (city: CityLayout) => CityMesh = drawnNeighborhoodMesh;
export const cityCamera: typeof sceneCamera = sceneCamera;
export const placeAt: typeof pickPlace = pickPlace;

// What the dog bake (scripts/body-bake-canines.mjs) needs: the body file reader, the breeds, their coats and leg
// heights, and the palette unpacker.
export { readGlb, dogBreeds, dogCoat, dogLegs } from "./shared/three/index.ts";
export { unpackRgb } from "./shared/layout/index.ts";

// The portrait preview of a person on a customizable base, from the same file and look the world draws.
export { drawCharacterPortrait, type PortraitFrame } from "./shared/three/index.ts";

export { preloadScenePeople } from "./shared/three/index.ts";
