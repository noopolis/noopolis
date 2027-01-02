// Paint the streets first. Assemble one complete field before replacing the previous trees.
import type { WorkSteps } from "../../../core/index.ts";
import type { Backdrop, TreeSource } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { surveyedTrees } from "./city-survey.ts";
import { withYardTrees } from "./city-survey-trees.ts";
import { cityTreeField, remapReplanted } from "./city-tree-field.ts";
import { cityYardTreeField, yardSkipMapTrees, yardTreeSteps } from "./city-yard-trees.ts";
import { yardLook } from "./city-yards-late.ts";
import { realDoral } from "./doral-look.ts";
import { pompeiiGardenSkipMapTrees, pompeiiGardenTreeField } from "./pompeii-garden-trees.ts";

function* plant(map: CityMap): WorkSteps<TreeSource | null> {
  if (realDoral(map.city)) return null; // The aerial layer draws the measured trees.
  if (map.city === "pompeii") {
    const street = cityTreeField(map, pompeiiGardenSkipMapTrees(map));
    const garden = pompeiiGardenTreeField(map);
    return joinedTrees([street, garden].filter((s): s is TreeSource => s !== null));
  }
  const look = yardLook(map), trunks = look && new look.TrunkGrid();
  // Keep the accepted map trunks. Placing yard trees must not repeat all the roof and road checks.
  const skip = look ? yield* look.yardSkipSteps(map, trunks) : yardSkipMapTrees(map);
  const street = withYardTrees(map, cityTreeField(map, skip, remapReplanted(map, () => surveyedTrees(map.city))));
  const yard = yield* yardTreeSteps(map, trunks);
  const plants = look ? yield* look.yardPlantSteps(map) : null;
  const sources = [street, yard, plants].filter((s): s is TreeSource => s !== null);
  const joined = sources.length > 1 ? joinedTrees(sources) : sources[0] ?? null;
  return look && joined ? look.withTileYards(map, joined, cityYardTreeField) : joined;
}

export function backdropTrees(map: CityMap): Pick<Backdrop, "prepareTrees" | "trees" | "usesTreeAtlas"> {
  let trees: TreeSource | null | undefined;
  const work = plant(map);
  const prepareTrees = (ms: number): boolean => {
    if (trees !== undefined) return true;
    const until = performance.now() + ms;
    do {
      const next = work.next();
      if (next.done) {
        trees = next.value;
        return true;
      }
    } while (performance.now() < until);
    return false;
  };
  return { usesTreeAtlas: !realDoral(map.city) && map.trees.length > 0, prepareTrees, trees() { prepareTrees(Infinity); return trees!; } };
}
