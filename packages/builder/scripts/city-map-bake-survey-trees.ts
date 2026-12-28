// Trees of the map that would stand in a surveyed or filled-in lane: each moves to the pavement strip beside the kerb,
// or is left out where there is no room.
import type { Point2 } from "../src/worlds/shared/layout/index.ts";

export interface TreeGround {
  /** Whether a point lies this deep (m) in a carriageway. */
  inRoad: (p: Point2, deep: number) => boolean;
  /** Whether a trunk may stand here: on a pavement, strip or lawn, clear of houses and tracks. */
  free: (p: Point2) => boolean;
}
/** How deep in a lane a tree may stand, its room to the kerb, to the next tree, and how far it moves (m). */
const DEEP = .5, KERB = .6, APART = 3, REACH = 9;

/** The trees that move, by their place in `trees`: to a point, or away. */
export function clearLanes(trees: readonly Point2[], { inRoad, free }: TreeGround): Map<number, Point2 | null> {
  const moved = new Map<number, Point2 | null>(), cells = new Map<string, Point2[]>();
  const cell = (p: Point2, i = 0, j = 0): string => (Math.floor(p[0] / APART) + i) + "," + (Math.floor(p[1] / APART) + j);
  const stand = (p: Point2): void => { cells.set(cell(p), [...cells.get(cell(p)) ?? [], p]); };
  const deep = trees.map((p) => inRoad(p, DEEP));
  trees.forEach((p, i) => { if (!deep[i]) stand(p); });
  const crowded = (p: Point2): boolean => [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => cells.get(cell(p, i, j))?.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < APART)));
  const ring = (p: Point2, reach: number, count: number): Point2[] =>
    Array.from({ length: count }, (_, k): Point2 => [p[0] + reach * Math.cos(k * 2 * Math.PI / count), p[1] + reach * Math.sin(k * 2 * Math.PI / count)]);
  trees.forEach((tree, i) => {
    if (!deep[i]) return;
    let at: Point2 | undefined;
    for (let reach = .5; !at && reach <= REACH; reach += .25)
      at = ring(tree, reach, 32).find((p) => free(p) && !crowded(p) && [p, ...ring(p, KERB, 8)].every((q) => !inRoad(q, 0)));
    if (at) stand(at);
    moved.set(i, at ?? null);
  });
  return moved;
}
