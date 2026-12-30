// The yards of a city as the Detailed look has them: the city's own file (yards.json) with what the street index adds,
// and the houses whose real outline the index knows. The Detailed resolver registers when the lazy yard chunk loads.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import type { CityYards } from "./city-map-yards.ts";

export interface DetailedYardResolvers {
  yardsOf(map: CityMap): CityYards | undefined;
  housesOf(map: CityMap): readonly MapBuilding[];
}

let resolvers: DetailedYardResolvers | undefined;

export const registerDetailedYards = (next: DetailedYardResolvers): void => { resolvers = next; };
export const yardsOf = (map: CityMap): CityYards | undefined => resolvers ? resolvers.yardsOf(map) : map.yards;
export const housesOf = (map: CityMap): readonly MapBuilding[] => resolvers ? resolvers.housesOf(map) : map.buildings;
