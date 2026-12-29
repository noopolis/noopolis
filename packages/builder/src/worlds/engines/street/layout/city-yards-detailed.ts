// The yards of a city as the Detailed look has them: the city's own file (yards.json) with what the street index adds,
// and the houses whose real outline the index knows. Every other look keeps the file and the map.
import { renderLook } from "../../../core/index.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { boxOf } from "./city-map-plane.ts";
import { decodeYards, type CityYards } from "./city-map-yards.ts";
import { streetIndex } from "./city-street-tiles.ts";
import type { HouseShape } from "./city-map-street.ts";

/** True where the yards take the Detailed look: leaves on the hedges, brick on the extensions, boards on the sheds. */
export const detailedYards = (map: CityMap): boolean => renderLook() === "detailed" && !!map.yards;

const joined = new WeakMap<CityYards, CityYards>();

export function yardsOf(map: CityMap): CityYards | undefined {
  const own = map.yards, more = detailedYards(map) ? streetIndex(map.city)?.yards?.more : undefined;
  if (!own || !more) return own;
  let all = joined.get(own);
  if (!all) {
    const added = decodeYards(more), first = <T>(a: readonly T[], b: readonly T[]): T[] => [...a, ...b];
    joined.set(own, all = {
      ...own,
      patches: first(own.patches, added.patches), dividers: first(own.dividers, added.dividers), sheds: first(own.sheds, added.sheds),
      trees: first(own.trees, added.trees), shrubs: first(own.shrubs, added.shrubs), props: first(own.props, added.props),
      inPrivateYard: (x, z) => own.inPrivateYard(x, z) || added.inPrivateYard(x, z),
    });
  }
  return all;
}

const reshape = (b: MapBuilding, { ring, top }: HouseShape): MapBuilding => {
  const box = boxOf(ring);
  return { ...b, rings: [[...ring]], top, box, centre: [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2] };
};

/** The map's houses, with their real outline where the index knows it. */
export function housesOf(map: CityMap): readonly MapBuilding[] {
  const shapes = renderLook() === "detailed" ? streetIndex(map.city)?.yards?.houses : undefined;
  if (!shapes?.length) return map.buildings;
  const houses = [...map.buildings];
  for (const shape of shapes) { const b = houses[shape.index]; if (b) houses[shape.index] = reshape(b, shape); }
  return houses;
}
