// The trees of a surveyed city's yards and parks that its map does not have (city-map-bake-survey-yards.ts): they join
// the map's own trees as soon as the survey is in. Every other look and city keeps its own.
import type { TreeSource } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { isSurveyed, surveyedYardTrees } from "./city-survey.ts";
import { cityTreeField } from "./city-tree-field.ts";

export function withYardTrees(map: CityMap, own: TreeSource | null): TreeSource | null {
  if (!own || !isSurveyed(map.city)) return own;
  let joined: TreeSource | undefined;
  const now = (): TreeSource => {
    const yards = surveyedYardTrees(map.city);
    if (!yards?.length) return own;
    return joined ??= joinedTrees([own, cityTreeField({ ...map, trees: yards.map(({ at }) => at), treeKinds: yards.map(() => "unknown"), treeHeights: yards.map(({ height }) => height) })!])!;
  };
  return {
    stride: own.stride,
    get cells() { return now().cells; },
    get count() { return now().count; },
    places: () => now() === own ? own.places?.() : joined,
    model: (tree, lod, day) => now().model(tree, lod, day),
    instances: (day) => now().instances(day),
  };
}
