// Live trams, metros and trains drawn as their city's real fleet (transit-sets.ts): each vehicle's cars strung along
// the drawn rails from its pose, so a 30 m tram bends through a curve on its bogies instead of cutting across it. At a
// stop its door leaves slide open, timed from the tick it stopped on, so the same moment always looks the same.
import type { Point } from "../../../shared/layout/index.ts";
import type { LiveLooks } from "../../../core/index.ts";
import { materialRgb, type TrafficInstance, type TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { railFollower } from "../layout/city-rail-follow.ts";
import { surveyStep } from "../three/city-survey.ts";
import { placeOnRails, type PlacedCar } from "../three/train-consist.ts";
import { carKind, setCarMesh, doorLeafMesh, doorPositions } from "../three/train-car-mesh.ts";
import { carCount, carLength, setLength, type TrainSet } from "../three/train-sets.ts";
import { transitSetOf } from "../three/transit-sets.ts";

const INK = materialRgb("#808080");
const RAIL_MODES: Readonly<Record<string, "tram" | "rail" | "metro">> = { tram: "tram", train: "rail", rail: "rail", subway: "metro" };
// Ticks the doors take to open once the vehicle has stopped.
export const DOOR_TICKS = .3;

type DwellPose = TrafficPose & { dwellSince?: unknown; dwellUntil?: unknown; progress?: unknown };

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
  const until = Number(pose.dwellUntil);
  const fraction = Number.isFinite(until) ? Math.min(t, Math.max(0, (until - renderTick) / DOOR_TICKS)) : t;
  return fraction * fraction * (3 - 2 * fraction);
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

/** Build the city's surface fleets between frames before the first live train needs them.
 * Door leaves use separate meshes only when a train actually opens them. */
export function* prepareTransitCars(cityId: string | undefined, lines: Iterable<{ mode: string; vehicleModel: string; underground?: boolean | undefined }>) {
  const seen = new Set<TrainSet>();
  for (const line of lines) {
    if (line.underground || !RAIL_MODES[line.mode]) continue;
    const set = transitSetOf(cityId, line.vehicleModel, line.mode, 1)?.set;
    if (!set || seen.has(set)) continue;
    seen.add(set);
    for (let i = 0; i < carCount(set); i++) {
      const { role, raised } = carKind(set, i);
      setCarMesh(set, role, raised, !!set.leaves);
      yield;
    }
  }
}

// On surveyed streets a tram's cars draw over the street's own rails: each end moves with the rails under it.
function onSurveyedRails(cars: PlacedCar[], city: string, perMetre: number): PlacedCar[] {
  return cars.map((car) => {
    const [x = 0, y = 0, z = 0] = car.at, half = carLength(car.set, car.index) * perMetre * .3, c = Math.cos(car.heading) * half, s = Math.sin(car.heading) * half;
    const [ax, az] = surveyStep(city, "trackShift", x + c, z + s), front = [x + c + ax, z + s + az] as const;
    const [bx, bz] = surveyStep(city, "trackShift", x - c, z - s), back = [x - c + bx, z - s + bz] as const;
    return { ...car, at: [(front[0] + back[0]) / 2, y, (front[1] + back[1]) / 2], heading: Math.atan2(front[1] - back[1], front[0] - back[0]) };
  });
}

const ROAD: ReadonlySet<string> = new Set(["drive", "car", "van", "taxi", "bus", "cart", "cycle"]);
/** A road vehicle, or a tram, where it draws on a surveyed street. */
export function onSurveyedStreet<T extends TrafficPose>(pose: T, city: string | undefined): T {
  const { mode, at } = pose, field = mode === "tram" ? "trackShift" : mode && ROAD.has(mode) && !pose.parked ? "roadShift" : undefined;
  if (!city || !field || !at || pose.underground) return pose;
  const [dx, dz] = surveyStep(city, field, at[0]!, at[2]!);
  return dx || dz ? { ...pose, at: [at[0]! + dx, at[1]!, at[2]! + dz] } : pose;
}

/** The same car transforms drive the sliding leaves, passenger footpaths and seats. */
export function placedFleet(pose: TrafficPose, cityId: string | undefined, map: CityMap, shut = false) {
  const kind = pose.mode && RAIL_MODES[pose.mode], at = pose.at;
  const draw = kind && !pose.underground && at && transitSetOf(cityId, pose.vehicleModel, pose.mode, pose.scale ?? 1);
  if (!draw || !kind || !at || !pose.id) return;
  const cars = placeOnRails(draw.set, railFollower(map, kind), at, pose.heading ?? 0, draw.unit,
    String(pose.vehicleId ?? pose.id), shut);
  return { ...draw, kind, cars: kind === "tram" ? onSurveyedRails(cars, map.city, draw.unit) : cars };
}

/** The poses left to draw as plain models, and the cars of those drawn as a fleet. */
export function transitConsists(poses: readonly TrafficPose[], cityId: string | undefined, map: CityMap | undefined, renderTick = 0, looks?: LiveLooks):
  { rest: TrafficPose[]; cars: TrafficInstance[] } {
  if (!map || !cityId) return { rest: poses as TrafficPose[], cars: [] };
  const rest: TrafficPose[] = [], cars: TrafficInstance[] = [];
  for (const pose of poses) {
    const open = doorsOpen(pose, renderTick);
    const draw = placedFleet(pose, cityId, map, open <= 0);
    if (!draw) { rest.push(pose.mode === "tram" ? pose : onSurveyedStreet(pose, cityId)); continue; }
    const { kind } = draw;
    for (const car of draw.cars) {
      cars.push({ id: car.id, consist: pose, mode: kind === "tram" ? "tram" : "train", model: kind === "tram" ? "tram" : "train", at: car.at,
        heading: car.heading, turn: [Math.cos(car.heading), Math.sin(car.heading)], scale: draw.unit, step: 0, ink: INK,
        mesh: car.mesh,
        fleet: { pose, index: car.index, count: carCount(draw.set), looks },
        ...(pose.service ? { service: pose.service, vehicleId: pose.vehicleId } : {}) });
      if (draw.set.leaves && open > 0) leaves(car, pose, draw.unit, open, cars);
    }
  }
  return { rest, cars };
}
