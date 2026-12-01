// Rome's civic buildings: curia, basilica, temple, theatres, baths and the forum. One builder per model id.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { CivicBuilder, CivicBuilt, CivicLot } from "./civic-parts.ts";

// A plain block until the model is drawn.
function block(m: CitySolids, lot: CivicLot): CivicBuilt {
  const top = lot.y + 3;
  m.box(lot.x, lot.y, lot.z, lot.width, 3, lot.depth, "#e3c9a0");
  return { top, anchor: [lot.x, top + .4, lot.z] };
}

export const romanModels = {
  curia: block, basilica: block, "statio-urbana": block, "vigiles-station": block, valetudinarium: block,
  "cursus-statio": block, "pediment-temple": block, theatrum: block, amphitheatrum: block, thermae: block,
  argentaria: block, pinacotheca: block, bibliotheca: block, tabularium: block, forum: block,
} as const satisfies Record<string, CivicBuilder>;
