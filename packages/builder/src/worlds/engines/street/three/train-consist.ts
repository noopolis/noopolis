// A train set strung along a track: each car placed by the two points of it that ride the rails, so on a curve its
// bogies stay over the track and the body cuts the chord, as a real car does.
import type { TrainModel } from "@noopolis/model";
import type { Point } from "../../../shared/layout/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import type { RailSettle } from "../layout/berlin-hbf-tracks.ts";
import type { RailFollower } from "../layout/city-rail-follow.ts";
import { carKind, carPivots, setCarMesh } from "./train-car-mesh.ts";
import { carCount, carLength, setLength, TRAIN_SETS, type TrainSet } from "./train-sets.ts";

// A track to run on: its length in units and the point at a distance along it.
export interface Track { length: number; atDistance(distance: number): { at: readonly number[] } }

export interface PlacedCar { id: string; mesh: CityMesh; at: Point; heading: number; set: TrainSet; index: number }

/**
 * The cars of a set, given the point `back` units behind its front along the rails (undefined off the track), on a
 * track drawn at `unit` metres per unit. Cars with a pivot off the track are left out.
 */
function stringCars(set: TrainSet, behind: (back: number) => readonly number[] | undefined, unit: number, id: string, shut = false): PlacedCar[] {
  const cars: PlacedCar[] = [];
  let nose = 0;
  for (let index = 0; index < carCount(set); index++) {
    const length = carLength(set, index), { role, raised } = carKind(set, index);
    const centre = nose + length / unit / 2;
    nose += length / unit;
    // The trailing cab runs turned round: its own front faces back along the train.
    const turned = role === "tail";
    const [a, b] = carPivots(set, role, length).map((x) => (turned ? -x : x) / unit) as [number, number];
    // Asked nearest the front first, so a follower walking back along the rails only ever goes on.
    const [first, second] = centre - a <= centre - b ? [centre - a, centre - b] : [centre - b, centre - a];
    const one = behind(first), two = behind(second);
    const p = centre - a === first ? one : two, q = centre - a === first ? two : one;
    if (!p || !q) continue;
    // p and q are the car's own front and rear pivots, so they give its heading either way round.
    const dx = p[0]! - q[0]!, dz = p[2]! - q[2]!, span = Math.hypot(dx, dz) || 1;
    // The car's middle sits back along the run from the pivots' midpoint by how far off-centre they are.
    const off = (a + b) / 2 * (turned ? -1 : 1), ux = dx / span, uz = dz / span;
    const point: Point = [(p[0]! + q[0]!) / 2 - ux * off, (p[1]! + q[1]!) / 2, (p[2]! + q[2]!) / 2 - uz * off];
    cars.push({ id: id + "/" + index, mesh: setCarMesh(set, role, raised, shut), at: point, heading: Math.atan2(dz, dx), set, index });
  }
  return cars;
}

/**
 * The cars of a set whose front is `front` units along its run, on a track drawn at `unit` metres per unit. A run in
 * `reverse` starts at the track's far end. Cars off either end of the track (beyond the map) are left out. `settle`
 * moves each point onto the rail drawn there.
 */
export function placeConsist(model: TrainModel, track: Track, front: number, reverse: boolean, unit: number, id: string, settle?: RailSettle): PlacedCar[] {
  return stringCars(TRAIN_SETS[model], (back) => {
    const along = front - back, distance = reverse ? track.length - along : along;
    if (distance < 0 || distance > track.length) return undefined;
    const { at } = track.atDistance(distance);
    return settle ? settle(at) : at;
  }, unit, id);
}

/**
 * The cars of a live vehicle centred at `at`, heading `heading`, strung along the rails a follower walks, with
 * `perMetre` world units to the set's metre. `settle` moves each point onto the rail drawn there.
 */
export function placeOnRails(set: TrainSet, rails: RailFollower, at: readonly number[], heading: number, perMetre: number, id: string, shut = false, settle?: RailSettle): PlacedCar[] {
  const [x = 0, y = 0, z = 0] = at, half = setLength(set) * perMetre / 2;
  const front = rails.walk(x, z, Math.cos(heading), Math.sin(heading), half);
  // Walking back from the front, each step on from the last point asked.
  let walked = 0, point = front;
  return stringCars(set, (back) => {
    point = rails.walk(point.x, point.z, point.dx, point.dz, -(back - walked));
    walked = back;
    return settle ? settle([point.x, y, point.z]) : [point.x, y, point.z];
  }, 1 / perMetre, id, shut);
}
