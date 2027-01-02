// Where a street camera's eye may stand on a real map: out of the map's buildings (walls and roofs), clear of the
// vehicles and people passing, and, when its subject is indoors, inside that building's floor. Plain geometry over
// the baked map (street-shot.ts asks it).
import { inFootprint, metres, roadVehicleSize, toPlan, type Point } from "../../../shared/layout/index.ts";
import type { CityMap } from "./city-map-data.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { clearView, type ShotSubject, type ShotWorld, type Vec3 } from "./street-shot.ts";
import type { ShotSolids } from "./street-shot-solids.ts";

/** A body the eye keeps out of: a disc on the ground up to a height (a tram is a row of them). */
export interface ShotObstacle { x: number; z: number; r: number; top: number }
export interface ShotRoom { building: StreetBuilding; floor: number }
/** A drawn vehicle, parked or moving, as the eye keeps out of it. */
export interface ShotVehicle {
  id?: string | undefined; vehicleId?: unknown; mode?: string | undefined; at?: Point | undefined; heading?: number | undefined;
  scale?: number | undefined; underground?: boolean | undefined;
}
/** Length, half width and height of a vehicle, in units. */
export type VehicleBox = readonly [number, number, number];

const ROAD_MODES = new Set(["car", "drive", "taxi", "van"]);
// How far from the subject a vehicle may hide it or hold the eye.
const VEHICLE_REACH = 40;

/** The vehicles near `at` as rows of discs the eye keeps out of: road vehicles at the size they are drawn
 *  (vehicle-sizes.ts, at their pose's scale), others by `boxes`; the one followed or ridden (`own`) is the shot's own. */
export function vehicleObstacles(vehicles: Iterable<ShotVehicle>, at: Vec3, own: string | undefined,
  boxes: Readonly<Record<string, VehicleBox>>): ShotObstacle[] {
  const out: ShotObstacle[] = [];
  for (const v of vehicles) {
    const p = v.at, id = typeof v.vehicleId === "string" ? v.vehicleId : v.id, mode = String(v.mode);
    if (!p || v.underground || (own !== undefined && id === own) || Math.hypot((p[0] ?? 0) - at[0], (p[2] ?? 0) - at[2]) > VEHICLE_REACH) continue;
    const road = ROAD_MODES.has(mode) ? roadVehicleSize(mode) : undefined, k = road ? v.scale ?? 1 : 1;
    const box = road ? [metres(road.length) * k, metres(road.width) / 2 * k, metres(road.height) * k] as const : boxes[mode];
    if (!box) continue;
    const [length, half, top] = box, c = Math.cos(v.heading ?? 0), s = Math.sin(v.heading ?? 0), steps = Math.max(1, Math.round(length / (half * 1.6)));
    for (let i = 0; i <= steps; i++) {
      const along = (i / steps - .5) * length;
      out.push({ x: (p[0] ?? 0) + c * along, z: (p[2] ?? 0) + s * along, r: half + .25, top: (p[1] ?? 0) + top });
    }
  }
  return out;
}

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
export function shotWorld(map: CityMap | undefined, room?: ShotRoom, obstacles: readonly ShotObstacle[] = [], solids?: ShotSolids, resident?: ShotSubject): ShotWorld {
  const blocks = { ...(solids?.count && { blocks: solids.blocks }), ...(solids?.separates && { separates: solids.separates }) };
  const blocked = (x: number, y: number, z: number): boolean => {
    const other = resident?.partner;
    if (other && y < other[1] + resident.height * 1.18 && Math.hypot(x - other[0], z - other[2]) < resident.height * .32) return true;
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
      const [px, , pz] = toPlan(frame, [x, 0, z]);
      return inFootprint([px - frame.x, pz - frame.z], frame.rings);
    };
    // A balcony still belongs to this floor, but the camera must stay outside the facade.
    const outside = resident && !inFloor(resident.at[0], resident.at[2]);
    const plan = resident && frame && toPlan(frame, resident.at);
    const zone = plan && solids?.home?.passages.find(({ bounds: [l, r, n, f] }) =>
      plan[0] >= l && plan[0] <= r && plan[2] >= n && plan[2] <= f);
    return { ...blocks, open(x, y, z) {
      if (y <= base + .05 || y >= ceiling - .08 || inFloor(x, z) === !!outside || blocked(x, y, z)) return false;
      if (!zone || !frame) return true;
      const [px, , pz] = toPlan(frame, [x, y, z]), [l, r, n, f] = zone.bounds;
      return px >= l && px <= r && pz >= n && pz <= f;
    } };
  }
  return {
    ...blocks,
    open(x, y, z) {
      if (blocked(x, y, z)) return false;
      if (!map) return y > .05;
      if (y < map.groundOffset(x, z) + .05) return false;
      for (const b of map.buildingsNear(x, z)) {
        if (b.hidden || b.outline || y > b.top + ROOF_CLEARANCE || y < b.base - ROOF_CLEARANCE) continue;
        if (inFootprint([x, z], b.rings)) return false;
      }
      return true;
    },
  };
}

/** Whether an eye stands clear of a city's mapped buildings with the body it follows in sight: the check the tour
 *  probe holds every drawn street frame to. */
export function mapSight(cityId: string): (eye: Vec3, body: Vec3) => boolean {
  const world = shotWorld(cityMapFor(cityId));
  return (eye, body) => clearView(world, eye, body, .12);
}
