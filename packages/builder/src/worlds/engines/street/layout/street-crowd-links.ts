// Maps the walking load the simulation reports per walk link onto the crowd index's polylines,
// so the drawn crowd follows the routes people actually take. Pure and view-only.
import { walkPairKey, type CrowdWalkIndex } from "./street-crowd-index.ts";

/** Values per walk link in `LiveFrame.walkLinks`: from x, from z, to x, to z, walkers on the link. */
export const WALK_LINK_STRIDE = 5;

export interface PolylineLoads {
  /** Walkers per polyline, indexed like `index.polylines`. */
  readonly loads: Float32Array;
  /** Walkers on links that matched a polyline. */
  readonly total: number;
}

// A frame's links never change, and the view draws many frames from one: each index keeps its last sum.
const lastSum = new WeakMap<CrowdWalkIndex, { links: ArrayLike<number> | undefined; sum: PolylineLoads }>();

/** Sums each link's walkers onto the polyline that holds that walk edge; unmatched links are left out. */
export function polylineLinkLoads(index: CrowdWalkIndex, links: ArrayLike<number> | undefined): PolylineLoads {
  const last = lastSum.get(index);
  if (last && last.links === links) return last.sum;
  const sum = sumLinkLoads(index, links);
  lastSum.set(index, { links, sum });
  return sum;
}

function sumLinkLoads(index: CrowdWalkIndex, links: ArrayLike<number> | undefined): PolylineLoads {
  const loads = new Float32Array(index.polylines.length);
  const edges = index.edgePolylines;
  let total = 0;
  if (!links || !edges) return { loads, total };
  for (let i = 0; i + WALK_LINK_STRIDE <= links.length; i += WALK_LINK_STRIDE) {
    const load = links[i + 4]!;
    if (!(load > 0)) continue;
    const poly = edges.get(walkPairKey(links[i]!, links[i + 1]!, links[i + 2]!, links[i + 3]!));
    if (poly === undefined) continue;
    loads[poly] = loads[poly]! + load;
    total += load;
  }
  return { loads, total };
}
