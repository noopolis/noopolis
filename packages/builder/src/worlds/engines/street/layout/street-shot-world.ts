// Where a street camera's eye may stand on a real map: out of the map's buildings (walls and roofs), clear of the
// vehicles and people passing, and, when its subject is indoors, inside that building's floor. Plain geometry over
// the baked map (street-shot.ts asks it).
import { pointInRing, toPlan } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import type { StreetBuilding } from "./street-scene.ts";
import type { ShotWorld } from "./street-shot.ts";
import type { ShotSolids } from "./street-shot-solids.ts";

/** A body the eye keeps out of: a disc on the ground up to a height (a tram is a row of them). */
export interface ShotObstacle { x: number; z: number; r: number; top: number }
export interface ShotRoom { building: StreetBuilding; floor: number }

const ROOF_CLEARANCE = .25;

/** The floor a body stands on in a building: its base and the ceiling over it. */
export function roomLevels({ building, floor }: ShotRoom): { base: number; ceiling: number } {
  const frame = building.frame, count = building.plan.floors.length, i = Math.max(0, Math.min(floor, count - 1));
  if (frame) {
    // A frame's levels stand above the ground, as the floor views read them.
    const base = frame.levels[i] ?? building.shell.base, next = frame.levels[i + 1];
    return { base, ceiling: frame.ceilings?.[i] ?? next ?? base + building.shell.height / count };
  }
  const storey = building.shell.height / count;
  return { base: building.shell.base + storey * i, ceiling: building.shell.base + storey * (i + 1) };
}

/** The open space round a subject: the street between the map's buildings, or the floor of the building it is in; and the
 *  furniture there (`solids`) a line of sight may run into. */
export function shotWorld(map: CityMap | undefined, room?: ShotRoom, obstacles: readonly ShotObstacle[] = [], solids?: ShotSolids): ShotWorld {
  const blocks = solids?.count ? { blocks: solids.blocks } : {};
  const blocked = (x: number, y: number, z: number): boolean => {
    for (const o of obstacles) if (y < o.top && Math.hypot(x - o.x, z - o.z) < o.r) return true;
    return false;
  };
  if (room) {
    const { building } = room, frame = building.frame, { base, ceiling } = roomLevels(room);
    const inFloor = (x: number, z: number): boolean => {
      if (!frame) {
        const half = building.shell.width / 2, depth = building.shell.depth / 2;
        return Math.abs(x - building.x) < half && Math.abs(z - building.z) < depth;
      }
      // Plan points are the frame's origin plus an offset; its rings are about the origin.
      const [px, , pz] = toPlan(frame, [x, 0, z]), outer = frame.rings[0];
      return !!outer && pointInRing([px - frame.x, pz - frame.z], outer);
    };
    return { open: (x, y, z) => y > base + .05 && y < ceiling - .08 && inFloor(x, z) && !blocked(x, y, z), ...blocks };
  }
  return {
    ...blocks,
    open(x, y, z) {
      if (blocked(x, y, z)) return false;
      if (!map) return y > .05;
      if (y < map.groundOffset(x, z) + .05) return false;
      for (const b of map.buildingsNear(x, z)) {
        if (b.hidden || b.outline || y > b.top + ROOF_CLEARANCE || y < b.base - ROOF_CLEARANCE) continue;
        const [outer] = b.rings;
        if (outer && pointInRing([x, z], outer)) return false;
      }
      return true;
    },
  };
}
