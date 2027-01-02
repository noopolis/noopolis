import type { AncientPaintingKit } from "./ancient-paintings-types.ts";
import { ROME_PAINTINGS_DATA } from "./rome-paintings-data.ts";
import { resolveRomePaintings, resolveRomePaintingTier } from "./rome-paintings-placements.ts";

export const paintingKit: AncientPaintingKit = {
  data: ROME_PAINTINGS_DATA,
  resolve: resolveRomePaintings,
  tier: resolveRomePaintingTier,
};
