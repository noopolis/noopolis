import type { AncientPaintingKit } from "./ancient-paintings-types.ts";

export const cityPaintingKit: (id: string) => AncientPaintingKit | undefined = () => undefined;
export const loadCityPaintings: (id: string) => Promise<void> = () => Promise.resolve();
