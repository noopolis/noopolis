// Districts that keep their own crowd. A city's walkers are placed from one budget spread over every path, so a district
// added to its map used to renumber, reweigh and reseed the paths of the districts beside it. A district the city declares
// as `outer` is indexed apart whether or not its map shows it: its paths are keyed by its id and their own shape, and the
// rest of the city draws exactly the same walkers with the district hidden or shown. A city with no such district draws
// as it always did.
import { cityById } from "./city-registry.ts";
import type { CrowdDistrict } from "./street-crowd-index.ts";
import type { StreetScene } from "./street-scene.ts";

/** The districts of this scene's city that keep their own crowd, by id: none for a city without an outer district. */
export function crowdDistricts(city: Pick<StreetScene, "mapCity">): readonly CrowdDistrict[] {
  if (!city.mapCity) return [];
  return cityById(city.mapCity).areas.filter((area) => area.outer && area.role === "district")
    .map((area) => ({ id: area.id, ring: area.ring })).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
