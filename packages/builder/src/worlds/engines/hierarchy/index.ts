// The hierarchy engine as the world contract sees it: the orbiting graph of groups and members.
import type { WorldEngine, WorldView } from "../../contract/world-engine.ts";
import { orbit } from "./canvas2d/orbit.js";
import { hierarchyThumbnail } from "./canvas2d/hierarchy-thumbnail.ts";

export const hierarchyEngine = {
  id: "hierarchy",
  mount: ({ canvas, project, ui, inspect, actions, dressing }): WorldView => orbit(canvas, project, ui, inspect, actions, dressing),
  thumbnail: hierarchyThumbnail,
} as const satisfies WorldEngine;
