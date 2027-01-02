import { patchPompeiiAmphitheatreMap } from "./pompeii-amphitheatre-ways.ts";
import { patchRomeAreaColossei } from "./rome-area-colossei.ts";
import type { CityMapPatches } from "./city-map-patches.ts";

const patches: Readonly<Record<string, CityMapPatches>> = {
  pompeii: { file: patchPompeiiAmphitheatreMap },
  rome: { cover: patchRomeAreaColossei },
};

export const cityMapPatches = (city: string): CityMapPatches | undefined => patches[city];

export const loadCityMapPatches: (city: string) => Promise<void> = () => Promise.resolve();
