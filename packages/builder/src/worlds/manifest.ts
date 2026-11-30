// The world engines, and the DOM side of the worlds feature. Code outside worlds/ imports only this
// file and contract/index.ts. Each registry skin names one of these engines (look.engine).
import type { EngineId, WorldEngine } from "./contract/world-engine.ts";
import { buildingEngine } from "./engines/building/index.ts";
import { hierarchyEngine } from "./engines/hierarchy/index.ts";
import { streetEngine } from "./engines/street/index.ts";
import { createMountScene, type MountScene } from "./host/mount-scene.ts";
import { createSceneThumbnail, type SceneThumbnail } from "./host/scene-thumbnail.ts";
import { sceneCamera } from "./shared/layout/scene-camera.ts";
import type { CityLayout } from "./shared/layout/city-layout.ts";
import type { CityMesh } from "./shared/three/city-mesh.ts";
import { placeAt as pickPlace } from "./shared/view/scene-picking.ts";
import { drawRobotAvatar as paintRobotAvatar, drawRobotAvatars as paintRobotAvatars } from "./shared/view/robot-avatars.ts";
import { createFinderMap as finderMap } from "./engines/street/view/street-finder-map.ts";
import { drawnNeighborhoodMesh } from "./engines/street/three/street-drawing.ts";

export const worldEngines = {
  street: streetEngine,
  building: buildingEngine,
  hierarchy: hierarchyEngine,
} as const satisfies Record<EngineId, WorldEngine>;

// Mounts the engine that draws the focused branch of a project into the world pane.
export type { MountedScene, MountScene, SceneActions, SceneUi } from "./host/mount-scene.ts";
export const mountScene: MountScene = createMountScene(worldEngines);

// A data URL of a project drawn in one skin (or cover kind), cached per project and architecture.
export const sceneThumbnail: SceneThumbnail = createSceneThumbnail(worldEngines);

// Robot portraits for every canvas[data-robot] below a root, or for one canvas.
export const drawRobotAvatars: typeof paintRobotAvatars = paintRobotAvatars;
export const drawRobotAvatar: typeof paintRobotAvatar = paintRobotAvatar;

// The street finder's atlas, used by the placement dialog.
export type { FinderMap } from "./engines/street/view/street-finder-map.ts";
export const createFinderMap: typeof finderMap = finderMap;

// Screen geometry of the street engine, for browser tests that click on a drawn place.
export const streetMesh: (city: CityLayout) => CityMesh = drawnNeighborhoodMesh;
export const cityCamera: typeof sceneCamera = sceneCamera;
export const placeAt: typeof pickPlace = pickPlace;
