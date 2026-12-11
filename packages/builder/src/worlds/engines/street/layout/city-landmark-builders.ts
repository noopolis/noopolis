// Every bespoke landmark builder, by the name a city's city.json gives it (`<city>/<name>`). A city adds its own here.
import { amsterdamLandmarks } from "./amsterdam-landmark-builders.ts";
import { berlinLandmarks } from "./berlin-landmark-builders.ts";
import { florenceLandmarks } from "./florence-landmark-builders.ts";
import { parisLandmarks } from "./paris-landmark-builders.ts";
import { tokyoLandmarks } from "./tokyo-landmark-builders.ts";
import { romeLandmarks } from "./rome-landmark-builders.ts";
import { athensLandmarks } from "./athens-landmark-builders.ts";
import { pompeiiLandmarks } from "./pompeii-landmark-builders.ts";
import { evianLandmarks } from "./evian-landmark-builders.ts";
import { doralLandmarks } from "./doral-landmark-builders.ts";
import { newYorkLandmarks } from "./new-york-landmark-builders.ts";
import { amsterdamNdsmLandmarks } from "./amsterdam-ndsm-landmarks.ts";
import { berlinZehlendorfLandmarks } from "./berlin-zehlendorf-landmarks.ts";
import { buenosAiresLandmarks } from "./buenos-aires-landmark-builders.ts";
import type { MapLandmark } from "./city-landmark-types.ts";

export const landmarkBuilders: Readonly<Record<string, MapLandmark>> = {
  ...amsterdamLandmarks,
  ...florenceLandmarks,
  ...parisLandmarks,
  ...berlinLandmarks,
  ...tokyoLandmarks,
  ...romeLandmarks,
  ...athensLandmarks,
  ...pompeiiLandmarks,
  ...evianLandmarks,
  ...doralLandmarks,
  ...newYorkLandmarks,
  ...amsterdamNdsmLandmarks,
  ...berlinZehlendorfLandmarks,
  ...buenosAiresLandmarks,
};
