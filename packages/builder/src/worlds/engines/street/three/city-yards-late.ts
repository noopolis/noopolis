// The Detailed look's yards come late (city-yard-look.ts): no other look and no other city loads their code.
import { renderLook } from "../../../core/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";

type YardLook = typeof import("./city-yard-look.ts");
let look: YardLook | undefined;

export async function loadYardLook(): Promise<void> {
  look ??= await import("./city-yard-look.ts");
}

/** How the yards of this map are drawn in the Detailed look; undefined where they keep their plain shapes. */
export const yardLook = (map: CityMap): YardLook | undefined => renderLook() === "detailed" && map.yards ? look : undefined;
