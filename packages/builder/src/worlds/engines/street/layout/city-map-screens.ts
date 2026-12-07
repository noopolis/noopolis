// A city's lit screens (city.json `night.screens`): the footprint edges of buildings that face one of the named open
// spaces across the street, such as Times Square's plazas. The backdrop stacks billboards and screens on them.
import { finishSteps, type WorkSteps } from "../../../contract/steps.ts";
import type { CityMap } from "./city-map-data.ts";
import { frontsOf, type Segment } from "./city-map-night-windows.ts";
import { cityById } from "./city-registry.ts";

/** One building's screened edges (index i is the edge from point i to i + 1) and how high over its ground floor they
 *  rise, in units. */
export interface ScreenFront { edges: ReadonlySet<number>; rise: number }

/** Building index to its screened edges. */
export function screenFronts(map: CityMap): Map<number, ScreenFront> {
  return finishSteps(screenFrontsInSteps(map));
}

// The same, pausing every few hundred buildings.
export function* screenFrontsInSteps(map: CityMap): WorkSteps<Map<number, ScreenFront>> {
  const screens = new Map<number, ScreenFront>();
  for (const group of cityById(map.city).definition.night.screens ?? []) {
    const names = new Set(group.covers), segments: Segment[] = [];
    for (const cover of map.cover)
      if (cover.name && names.has(cover.name))
        for (const ring of cover.rings) segments.push(...ring.map((p, i): Segment => [p, ring[(i + 1) % ring.length]!]));
    const fronts = new Map<number, Set<number>>();
    yield* frontsOf(map, segments, undefined, fronts, group.reach);
    for (const [index, edges] of fronts) {
      const had = screens.get(index);
      screens.set(index, { edges: new Set([...had?.edges ?? [], ...edges]), rise: Math.max(had?.rise ?? 0, group.rise) });
    }
  }
  return screens;
}
