import type { AncientPaintingKit } from "./ancient-paintings-types.ts";
import { POMPEII_PAINTINGS_DATA } from "./pompeii-paintings-rooms.ts";
import { resolvePompeiiPaintings, resolvePompeiiPaintingTier } from "./pompeii-paintings-placements.ts";

export const paintingKit: AncientPaintingKit = {
  data: POMPEII_PAINTINGS_DATA,
  resolve: resolvePompeiiPaintings,
  tier: resolvePompeiiPaintingTier,
};
