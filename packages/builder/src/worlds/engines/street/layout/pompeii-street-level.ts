// How high the drawn ground lies outside a Pompeii venue: bare earth, a square or garden over it, a footpath over those,
// a carriageway or its raised walk. The heights are those the ground is drawn with (city-map-levels.ts and the lift each
// layer gets on terrain), so people on their way to a venue stand on what is seen and not a hand over it.
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import type { CityMap, MapWay } from "./city-map-data.ts";
import { GROUND_Y, ROAD_Y, WALK_Y, coverY } from "./city-map-levels.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { DRIVABLE_WAYS, SIDEWALK_WIDTH, wayHalfWidth, waySidewalkKerbs } from "./city-map-way-width.ts";

/** Lift over the terrain of the drawn layers: land, cover, footpath, raised walk, carriageway. */
const LIFT = { cover: 0.038, path: 0.056, walk: 0.065, road: 0.092 } as const;
const RAISED = 0.085, CELL = 8, REACH = 4;

const grids = new WeakMap<CityMap, Map<string, MapWay[]>>();
function waysAt(map: CityMap, x: number, z: number): readonly MapWay[] {
  let grid = grids.get(map);
  if (!grid) {
    grids.set(map, (grid = new Map()));
    for (const way of map.ways) for (const key of new Set(way.points.flatMap((a, i) => {
      const b = way.points[i + 1] ?? a, out: string[] = [];
      for (let gx = Math.floor((Math.min(a[0], b[0]) - REACH) / CELL); gx <= Math.floor((Math.max(a[0], b[0]) + REACH) / CELL); gx++)
        for (let gz = Math.floor((Math.min(a[1], b[1]) - REACH) / CELL); gz <= Math.floor((Math.max(a[1], b[1]) + REACH) / CELL); gz++) out.push(`${gx},${gz}`);
      return out;
    }))) { const list = grid.get(key); if (list) list.push(way); else grid.set(key, [way]); }
  }
  return grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];
}

/** The top of what is drawn on the ground at a point, world units. */
export function streetLevel(map: CityMap, x: number, z: number): number {
  const p: Point2 = [x, z], cover = map.cover.filter((c) => inFootprint(p, c.rings)).at(-1);
  let y = cover ? coverY(cover.kind) + LIFT.cover : GROUND_Y;
  for (const way of waysAt(map, x, z)) {
    let far = Infinity;
    for (let i = 1; i < way.points.length; i++) far = Math.min(far, projectOnSegment(p, way.points[i - 1]!, way.points[i]!).distance);
    const half = wayHalfWidth(way), drivable = DRIVABLE_WAYS.has(way.kind);
    // A foot street or footpath over a square is not drawn: the square's own paving runs on.
    if (far <= half) { if (drivable || !cover) y = Math.max(y, drivable || way.kind === "pedestrian" ? ROAD_Y + LIFT.road : WALK_Y + LIFT.path); }
    else if (far <= half + SIDEWALK_WIDTH && waySidewalkKerbs(way).some(Boolean)) y = Math.max(y, WALK_Y + RAISED + LIFT.walk);
  }
  return y + (map.hasTerrain ? map.groundOffset(x, z) : 0);
}
