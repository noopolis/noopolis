import type { AncientPaintingKit } from "./ancient-paintings-types.ts";
import { paintingKit as pompeii } from "./pompeii-painting-kit.ts";
import { paintingKit as rome } from "./rome-painting-kit.ts";

const kits = new Map([["pompeii", pompeii], ["rome", rome]]);
export const cityPaintingKit = (id: string): AncientPaintingKit | undefined => kits.get(id);
