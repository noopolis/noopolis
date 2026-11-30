// The world engines, and the DOM side of the worlds feature. Code outside worlds/ imports only this
// file and contract/index.ts. Each registry skin names one of these engines (look.engine).
import type { EngineId, WorldEngine } from "./contract/world-engine.ts";
import { buildingEngine } from "./engines/building/index.ts";
import { hierarchyEngine } from "./engines/hierarchy/index.ts";
import { streetEngine } from "./engines/street/index.ts";
import { createMountScene } from "./host/mount-scene.js";
import { createSceneThumbnail } from "./host/scene-thumbnail.js";
import { cityCamera as drawnCityCamera, placeAt as drawnPlaceAt } from "./shared/canvas2d/city-painter.js";
import { drawRobotAvatar as paintRobotAvatar, drawRobotAvatars as paintRobotAvatars } from "./shared/canvas2d/robot-avatars.js";
import { createFinderMap as finderMap } from "./engines/street/canvas2d/street-finder-map.js";
import { streetMesh as drawnStreetMesh } from "./engines/street/canvas2d/city-blocks.js";

export const worldEngines = {
  street: streetEngine,
  building: buildingEngine,
  hierarchy: hierarchyEngine,
} as const satisfies Record<EngineId, WorldEngine>;

// What the world pane holds after mounting: the engine's view plus the branch that owns it.
export interface MountedScene {
  owner: string;
  draw(): void;
  resize(): void;
  [member: string]: unknown;
}

// Mounts the engine that draws the focused branch of a project into the world pane.
export const mountScene: (canvas: HTMLCanvasElement, project: unknown, ui: unknown, inspect: unknown, actions: unknown) =>
  MountedScene = createMountScene(worldEngines);

// A data URL of a project drawn in one skin (or cover kind), cached per project and architecture.
export const sceneThumbnail: (project: unknown, kind: string) => string = createSceneThumbnail(worldEngines);

export { orbitView } from "./host/world-pane.ts";

// Robot portraits for every canvas[data-robot] below a root, or for one canvas.
export const drawRobotAvatars: (root: ParentNode) => void = paintRobotAvatars;
export const drawRobotAvatar: (canvas: HTMLCanvasElement, ...rest: unknown[]) => void = paintRobotAvatar;

// The street finder's atlas, used by the placement dialog.
export interface FinderMap { update(view?: object): void; refresh(): void; dispose(): void }
export const createFinderMap: (host: HTMLElement, city: unknown, entries: unknown, options?: object) => FinderMap = finderMap;

// Screen geometry of the street engine, for browser tests that click on a drawn place.
export const streetMesh: (city: unknown) => unknown = drawnStreetMesh;
export const cityCamera: (bounds: unknown, height: number, view: object, width: number, depth: number, plan?: boolean) => unknown =
  drawnCityCamera;
export const placeAt: (...args: unknown[]) => string | null = drawnPlaceAt;

// Portrait markup for panes still built as HTML strings.
export { actorPortrait, avatar, portraitTile } from "./shared/canvas2d/avatar-markup.ts";
