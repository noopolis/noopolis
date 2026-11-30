// The street engine as the world contract sees it: city, metropolis and Roman Empire skins.
import type { WorldEngine, WorldView } from "../../contract/world-engine.ts";
import { mountStreetWorld } from "./canvas2d/street-world-view.js";
import { streetThumbnail } from "./canvas2d/street-thumbnail.ts";

export const streetEngine = {
  id: "street",
  mount: ({ canvas, project, ui, inspect, actions, dressing }): WorldView =>
    mountStreetWorld(canvas, project, ui, inspect, actions, dressing),
  thumbnail: streetThumbnail,
} as const satisfies WorldEngine;
