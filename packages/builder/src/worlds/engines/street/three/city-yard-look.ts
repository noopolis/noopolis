// The code of the Detailed look's yards, one chunk that loads for that look alone (city-yards-late.ts).
import { registerDetailedYards } from "../layout/city-yards-detailed.ts";
import { detailedHousesOf, detailedYardsOf } from "../layout/city-yards-walls.ts";

registerDetailedYards({ yardsOf: detailedYardsOf, housesOf: detailedHousesOf });

export { clearOfObstacles, clearOfWalls, TrunkGrid } from "../layout/city-yards-walls.ts";
export { cityYardPlants } from "./city-yard-plants.ts";
export { withTileYards } from "./city-yard-tiles.ts";
export { clearOfRoofs, drawDetailedDivider, drawGardenHouse, isExtension, sunlitPatch, yardExtensions, yardSkipMapTreesDetailed, yardTreePlacer } from "./city-yards-detailed-draw.ts";
export { drawPlanter } from "./city-yards-planter.ts";
