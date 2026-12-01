// A modern town's civic buildings: a city hall with a clock tower, a columned courthouse, a glass hospital, a fire
// station with bay doors and the rest. One builder per model id.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { CivicBuilder, CivicBuilt, CivicLot } from "./civic-parts.ts";

// A plain block until the model is drawn.
function block(m: CitySolids, lot: CivicLot): CivicBuilt {
  const top = lot.y + 3;
  m.box(lot.x, lot.y, lot.z, lot.width, 3, lot.depth, "#d9cdb3");
  return { top, anchor: [lot.x, top + .4, lot.z] };
}

export const townModels = {
  "clock-tower-hall": block, "columned-courthouse": block, "police-station": block, "bay-door-firehouse": block,
  "glass-hospital": block, "post-office": block, "spire-temple": block, playhouse: block, "stadium-bowl": block,
  bathhouse: block, "bank-hall": block, "gallery-museum": block, "reading-library": block, "records-hall": block,
  "town-square": block,
} as const satisfies Record<string, CivicBuilder>;
