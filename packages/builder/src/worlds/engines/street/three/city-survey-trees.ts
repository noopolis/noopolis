// The trees of a surveyed city's yards and parks that its map does not have (city-map-bake-survey-yards.ts): they join
// the map's own trees as soon as the survey is in. Every other look and city keeps its own.
import { inFootprint } from "../../../shared/layout/index.ts";
import type { TreeSource } from "../../../shared/three/index.ts";
import { pointInBox } from "../layout/city-map-clip.ts";
import { croppedMapInfo } from "../layout/city-map-crop.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import type { CitySurveyIndex } from "../layout/city-map-survey.ts";
import { underStone } from "./berlin-stone-models.ts";
import { joinedTrees } from "./city-paged-trees.ts";
import { isSurveyed, surveyedYardTrees } from "./city-survey.ts";
import { cityTreeField } from "./city-tree-field.ts";

type YardTrees = CitySurveyIndex["yardTrees"];
const CELL = 8;
// Half a yard tree's crown, in metres.
const CROWN = 2.5;

/** The trees that stand free: the survey of the yards does not know the houses that only the surveyed roofs bring. */
export function treesClearOfHouses({ buildings }: Pick<CityMap, "buildings">, trees: YardTrees): YardTrees {
  const cells = new Map<string, number[]>(), built = new Set<number>(), cellOf = (v: number): number => Math.floor(v / CELL);
  trees.forEach(({ at: [x, z] }, i) => {
    const key = `${cellOf(x)},${cellOf(z)}`, cell = cells.get(key);
    if (cell) cell.push(i); else cells.set(key, [i]);
  });
  for (const { roofModel, hidden, base, box: [l, r, n, f], rings } of buildings) {
    if (!roofModel || hidden || base) continue;
    for (let x = cellOf(l); x <= cellOf(r); x++) for (let z = cellOf(n); z <= cellOf(f); z++) {
      for (const i of cells.get(`${x},${z}`) ?? []) if (inFootprint(trees[i]!.at, rings)) built.add(i);
    }
  }
  return built.size ? trees.filter((_tree, i) => !built.has(i)) : trees;
}

/** The trees that stand free of houses and of the stone landmarks, whose plans the map does not know. */
export const clearYardTrees = (map: CityMap, trees: YardTrees): YardTrees => treesClearOfHouses(map, trees).filter(({ at }) => !underStone(map.city, at, CROWN));

export function withYardTrees(map: CityMap, own: TreeSource | null): TreeSource | null {
  if (!own || !isSurveyed(map.city)) return own;
  // One tree after the other is asked for its model: the look and the survey are read once a frame, with the cells.
  let joined: TreeSource | undefined, shown: TreeSource | undefined;
  const now = (): TreeSource => {
    const surveyed = surveyedYardTrees(map.city);
    if (!surveyed?.length) return own;
    if (joined) return joined;
    const crop = croppedMapInfo(map);
    const scoped = crop ? surveyed.filter(({ at }) => pointInBox(at, map.bounds) && pointInRing(at, crop.outline)) : surveyed;
    const yards = clearYardTrees(map, scoped);
    if (!yards.length) return joined = own;
    const extra = cityTreeField({ ...map, trees: yards.map(({ at }) => at), treeKinds: yards.map(() => "unknown"), treeHeights: yards.map(({ height }) => height) });
    return joined = extra ? joinedTrees([own, extra]) ?? own : own;
  };
  return {
    stride: own.stride,
    get cells() { return (shown = now()).cells; },
    get count() { return now().count; },
    places: () => now() === own ? own.places?.() : joined,
    model: (tree, lod, day) => (shown ??= now()).model(tree, lod, day),
    instances: (day) => now().instances(day),
  };
}
