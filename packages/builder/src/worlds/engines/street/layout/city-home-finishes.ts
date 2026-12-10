// What a home's interior is dressed in, by its typology's id (city.json `typologies`): looks only, each skin's table.
// A city's skin adds its own finishes here; a typology without one keeps the plain rooms' finish.
import type { InteriorFinish } from "../../../shared/layout/index.ts";
import { amsterdamInteriorFinishes } from "./skin-amsterdam-interiors.ts";
import { berlinInteriorFinishes } from "./skin-berlin-interiors.ts";
import { florenceInteriorFinishes } from "./skin-florence-interiors.ts";
import { parisInteriorFinishes } from "./skin-paris-interiors.ts";
import { tokyoInteriorFinishes } from "./skin-tokyo-interiors.ts";
import { newYorkInteriorFinishes } from "./skin-new-york-interiors.ts";
import { romeInteriorFinishes } from "./skin-rome-interiors.ts";
import { athensInteriorFinishes } from "./skin-athens-interiors.ts";
import { pompeiiInteriorFinishes } from "./skin-pompeii-interiors.ts";
import { evianInteriorFinishes } from "./skin-evian-interiors.ts";
import { doralInteriorFinishes } from "./skin-doral-interiors.ts";
import { buenosAiresInteriorFinishes } from "./skin-buenos-aires-interiors.ts";

const finishes: Readonly<Record<string, InteriorFinish>> = {
  ...amsterdamInteriorFinishes,
  ...florenceInteriorFinishes,
  ...parisInteriorFinishes,
  ...berlinInteriorFinishes,
  ...tokyoInteriorFinishes,
  ...newYorkInteriorFinishes,
  ...romeInteriorFinishes,
  ...athensInteriorFinishes,
  ...pompeiiInteriorFinishes,
  ...evianInteriorFinishes,
  ...doralInteriorFinishes,
  ...buenosAiresInteriorFinishes,
};

/** The finish of a typology's homes, if a skin dresses them. */
export const homeFinish = (typology: string): InteriorFinish | undefined => finishes[typology];
