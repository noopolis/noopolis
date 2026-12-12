// The street engine as the world contract sees it: city, metropolis and real-city skins.
import type { WorldEngine } from "../../core/index.ts";
import { finishSteps } from "../../core/index.ts";
import { streetWorldSteps } from "./view/street-world-view.ts";
import { streetThumbnail } from "./view/street-thumbnail.ts";

export const streetEngine = {
  id: "street",
  mount: (target) => finishSteps(streetWorldSteps(target)),
  mountInSteps: streetWorldSteps,
  thumbnail: streetThumbnail,
} as const satisfies WorldEngine;
export * from "./three/civic-portrait.ts";
export * from "./three/street-drawing.ts";
export * from "./three/street-movement.ts";
export * from "./view/street-finder-map.ts";
export { streetFurniture } from "./view/street-opening.ts";
