import type { CityMapPatches } from "./city-map-patches.ts";

const loaded = new Map<string, CityMapPatches>();
const loaders: Readonly<Record<string, () => Promise<CityMapPatches>>> = {
  async pompeii() {
    const { patchPompeiiAmphitheatreMap } = await import("./pompeii-amphitheatre-ways.ts");
    return { file: patchPompeiiAmphitheatreMap };
  },
  async rome() {
    const { patchRomeAreaColossei } = await import("./rome-area-colossei.ts");
    return { cover: patchRomeAreaColossei };
  },
};

export function cityMapPatches(city: string): CityMapPatches | undefined {
  const patches = loaded.get(city);
  if (!patches && Object.hasOwn(loaders, city)) throw Error("Load map patches before decoding " + city);
  return patches;
}

export async function loadCityMapPatches(city: string): Promise<void> {
  if (!Object.hasOwn(loaders, city) || loaded.has(city)) return;
  loaded.set(city, await loaders[city]!());
}
