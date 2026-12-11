// Live trams, metros and trains drawn as their city's real fleet (transit-sets.ts): each vehicle's cars strung along
// the drawn rails from its pose, so a 30 m tram bends through a curve on its bogies instead of cutting across it. At a
// stop its door leaves slide open, timed from the tick it stopped on, so the same moment always looks the same.
import type { Point } from "../../../shared/layout/index.ts";
import type { LiveLooks } from "../../../core/index.ts";
import { materialRgb, type TrafficInstance, type TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { railFollower } from "../layout/city-rail-follow.ts";
import { placeOnRails, type PlacedCar } from "../three/train-consist.ts";
import { carKind, doorLeafMesh, doorPositions, setCarMesh } from "../three/train-car-mesh.ts";
import { carCount, carLength, setLength, type TrainSet } from "../three/train-sets.ts";
import { transitSetOf } from "../three/transit-sets.ts";

const INK = materialRgb("#808080");
const RAIL_MODES: Readonly<Record<string, "tram" | "rail" | "metro">> = { tram: "tram", train: "rail", rail: "rail", subway: "metro" };
// Ticks the doors take to open once the vehicle has stopped.
const DOOR_TICKS = .3;

type DwellPose = TrafficPose & { dwellSince?: unknown; progress?: unknown };

/**
 * How far a stopped vehicle's doors stand open, 0 shut to 1 open, at `renderTick`: open while it waits at a stop
 * (between ticks the frame marks the steps it stands still, live-motion.ts), timed from the tick it stopped on when
 * the frame keeps it.
 */
export function doorsOpen(pose: DwellPose, renderTick: number): number {
  const stopped = pose.waiting === true || (pose.stop !== undefined && Number(pose.progress) === 0);
  if (!stopped) return 0;
  const since = Number(pose.dwellSince);
  if (!Number.isFinite(since)) return 1;
  const t = Math.min(1, Math.max(0, (renderTick - since) / DOOR_TICKS));
  return t * t * (3 - 2 * t);
}

// The two leaves of every door of a car, each side, slid `open` of the way apart and pushed out from the body.
function leaves(car: PlacedCar, consist: TrafficPose, unit: number, open: number, out: TrafficInstance[]): void {
  const { set, index, at, heading } = car, c = Math.cos(heading), s = Math.sin(heading), mesh = doorLeafMesh(set);
  const w = set.doorWidth / 2, push = .06 * Math.min(1, open * 3);
  for (const x of doorPositions(set, carLength(set, index))) {
    for (const side of [-1, 1]) {
      const z = side * (set.width / 2 + .02 + push);
      for (const leaf of [-1, 1]) {
        const lx = x + leaf * (w / 2 + open * (w - .06));
        const point: Point = [at[0]! + (c * lx - s * z) * unit, at[1]! + set.floor * unit, at[2]! + (s * lx + c * z) * unit];
        // A leaf on the near side faces out along -z: it turns round with the side.
        const facing = side > 0 ? heading : heading + Math.PI;
        out.push({ id: car.id + "/door", consist, vehicleId: consist.vehicleId, mode: "tram", model: "tram", at: point, heading: facing, turn: [Math.cos(facing), Math.sin(facing)],
          scale: unit, step: 0, ink: INK, mesh });
      }
    }
  }
}

/** Where a vehicle drawn as a fleet has its doors, in world units along it from its middle, or undefined. */
export function fleetDoors(pose: TrafficPose, cityId: string | undefined): number[] | undefined {
  const draw = transitSetOf(cityId, pose.vehicleModel, pose.mode, pose.scale ?? 1);
  if (!draw) return undefined;
  const { set, unit } = draw, doors: number[] = [];
  let nose = setLength(set) / 2;
  for (let index = 0; index < carCount(set); index++) {
    const length = carLength(set, index), middle = nose - length / 2;
    for (const x of doorPositions(set, length)) doors.push((middle + x) * unit);
    nose -= length;
  }
  return doors;
}

// A car of a set with sliding leaves, its doors shut.
const shutCar = (set: TrainSet, index: number): ReturnType<typeof setCarMesh> => {
  const { role, raised } = carKind(set, index);
  return setCarMesh(set, role, raised, true);
};

/** The poses left to draw as plain models, and the cars of those drawn as a fleet. */
export function transitConsists(poses: readonly TrafficPose[], cityId: string | undefined, map: CityMap | undefined, renderTick = 0, looks?: LiveLooks):
  { rest: TrafficPose[]; cars: TrafficInstance[] } {
  if (!map || !cityId) return { rest: poses as TrafficPose[], cars: [] };
  const rest: TrafficPose[] = [], cars: TrafficInstance[] = [];
  for (const pose of poses) {
    const kind = pose.mode ? RAIL_MODES[pose.mode] : undefined, at = pose.at;
    const draw = kind && !pose.underground && at?.length === 3 ? transitSetOf(cityId, pose.vehicleModel, pose.mode, pose.scale ?? 1) : undefined;
    if (!draw || !at || !pose.id) { rest.push(pose); continue; }
    const open = draw.set.leaves ? doorsOpen(pose, renderTick) : 0;
    for (const car of placeOnRails(draw.set, railFollower(map, kind!), at, pose.heading ?? 0, draw.unit, String(pose.vehicleId ?? pose.id))) {
      cars.push({ id: car.id, consist: pose, mode: kind === "tram" ? "tram" : "train", model: kind === "tram" ? "tram" : "train", at: car.at,
        heading: car.heading, turn: [Math.cos(car.heading), Math.sin(car.heading)], scale: draw.unit, step: 0, ink: INK,
        mesh: draw.set.leaves && open <= 0 ? shutCar(draw.set, car.index) : car.mesh,
        fleet: { pose, index: car.index, count: draw.set.cars, looks },
        ...(pose.service ? { service: pose.service, vehicleId: pose.vehicleId } : {}) });
      if (draw.set.leaves && open > 0) leaves(car, pose, draw.unit, open, cars);
    }
  }
  return { rest, cars };
}
