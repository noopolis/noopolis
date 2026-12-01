// The street engine as the world contract sees it: city, metropolis and Roman Empire skins.
import type { WorldEngine } from "../../contract/world-engine.ts";
import { finishSteps } from "../../contract/steps.ts";
import { streetWorldSteps } from "./view/street-world-view.ts";
import { streetThumbnail } from "./view/street-thumbnail.ts";

export const streetEngine = {
  id: "street",
  mount: (target) => finishSteps(streetWorldSteps(target)),
  mountInSteps: streetWorldSteps,
  thumbnail: streetThumbnail,
} as const satisfies WorldEngine;
