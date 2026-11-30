// The building engine as the world contract sees it: office building, summit hall and robot mind skins.
import type { WorldEngine, WorldView } from "../../contract/world-engine.ts";
import { mountBuilding } from "./canvas2d/building-view.js";
import { buildingThumbnail } from "./canvas2d/building-thumbnail.ts";

export const buildingEngine = {
  id: "building",
  mount: ({ canvas, project, ui, inspect, actions, dressing }): WorldView =>
    mountBuilding(canvas, project, ui, inspect, actions, dressing),
  thumbnail: buildingThumbnail,
} as const satisfies WorldEngine;
