// Districts that keep their own crowd. A city's walkers are placed from one budget spread over every path, so a district
// added to its map used to renumber, reweigh and reseed the paths of the districts beside it. A district listed here (an
// `outer` area the map reaches into) is indexed apart: its paths are keyed by its id and their own shape, and the rest
// of the city draws exactly as it would without the district.
import { cityById } from "./city-registry.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { areasOn } from "./city-map-area.ts";
import type { CrowdDistrict } from "./street-crowd-index.ts";
import type { StreetScene } from "./street-scene.ts";

/** The districts of this scene's map that keep their own crowd: none unless the map reaches into an outer district. */
export function crowdDistricts(city: Pick<StreetScene, "mapCity" | "mapArea">): readonly CrowdDistrict[] {
  if (!city.mapCity) return [];
  const map = cityMapFor(city.mapCity, city.mapArea);
  return areasOn(cityById(map.city), map).filter((area) => area.outer && area.role === "district")
    .map((area) => ({ id: area.id, ring: area.ring })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
