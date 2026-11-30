// The building engine as the world contract sees it: office building, summit hall and robot mind skins,
// drawn with three.js.
import type { WorldEngine, WorldView } from "../../contract/world-engine.ts";
import { buildingView, type BuildingUi } from "./view/building-view.ts";
import { buildingThumbnail } from "./view/thumbnail.ts";

export const buildingEngine = {
  id: "building",
  // The editor's view state carries the camera, floor and room this engine reads (see BuildingUi).
  mount: ({ canvas, project, ui, inspect, actions }): WorldView => buildingView(canvas, project, ui as BuildingUi, inspect, actions),
  thumbnail: buildingThumbnail,
} as const satisfies WorldEngine;
