// The dense modern city's civic buildings: taller and wider than the town's. One builder per model id.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { CivicBuilder, CivicBuilt, CivicLot } from "./civic-parts.ts";

// A plain block until the model is drawn.
function block(m: CitySolids, lot: CivicLot): CivicBuilt {
  const top = lot.y + 4;
  m.box(lot.x, lot.y, lot.z, lot.width, 4, lot.depth, "#b9c4c0");
  return { top, anchor: [lot.x, top + .4, lot.z] };
}

export const metropolisModels = {
  "civic-center-tower": block, "justice-tower": block, "precinct-tower": block, "hose-tower-firehouse": block,
  "medical-tower": block, "mail-center": block, cathedral: block, "opera-house": block, "arena-dome": block,
  "spa-tower": block, "bank-tower": block, "museum-atrium": block, "library-tower": block, "archive-vault": block,
  "civic-plaza": block,
} as const satisfies Record<string, CivicBuilder>;
