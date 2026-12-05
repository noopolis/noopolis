// A train set strung along a track: each car placed by the two points of it that ride the rails, so on a curve its
// bogies stay over the track and the body cuts the chord, as a real car does.
import type { TrainModel } from "@noopolis/model";
import type { Point } from "../../../shared/layout/scene-camera.ts";
import type { CityMesh } from "../../../shared/three/city-mesh.ts";
import { carKind, carPivots, trainCarMesh } from "./train-car-mesh.ts";
import { carLength, TRAIN_SETS } from "./train-sets.ts";

// A track to run on: its length in units and the point at a distance along it.
export interface Track { length: number; atDistance(distance: number): { at: readonly number[] } }

export interface PlacedCar { id: string; mesh: CityMesh; at: Point; heading: number }

/**
 * The cars of a set whose front is `front` units along its run, on a track drawn at `unit` metres per unit. A run in
 * `reverse` starts at the track's far end. Cars off either end of the track (beyond the map) are left out.
 */
export function placeConsist(model: TrainModel, track: Track, front: number, reverse: boolean, unit: number, id: string): PlacedCar[] {
  const set = TRAIN_SETS[model], cars: PlacedCar[] = [];
  // A distance along the run, measured from its start, as a point on the track.
  const at = (along: number): readonly number[] | undefined => {
    const distance = reverse ? track.length - along : along;
    return distance < 0 || distance > track.length ? undefined : track.atDistance(distance).at;
  };
  let nose = front;
  for (let index = 0; index < set.cars; index++) {
    const length = carLength(set, index), { role, raised } = carKind(set, index);
    const centre = nose - length / unit / 2;
    nose -= length / unit;
    // The trailing cab runs turned round: its own front faces back along the train.
    const turned = role === "tail";
    const [a, b] = carPivots(set, role, length).map((x) => (turned ? -x : x) / unit) as [number, number];
    const p = at(centre + a), q = at(centre + b);
    if (!p || !q) continue;
    // p and q are the car's own front and rear pivots, so they give its heading either way round.
    const dx = p[0]! - q[0]!, dz = p[2]! - q[2]!, span = Math.hypot(dx, dz) || 1;
    // The car's middle sits back along the run from the pivots' midpoint by how far off-centre they are.
    const back = (a + b) / 2 * (turned ? -1 : 1), ux = dx / span, uz = dz / span;
    const point: Point = [(p[0]! + q[0]!) / 2 - ux * back, (p[1]! + q[1]!) / 2, (p[2]! + q[2]!) / 2 - uz * back];
    cars.push({ id: id + "/" + index, mesh: trainCarMesh(model, role, raised), at: point, heading: Math.atan2(dz, dx) });
  }
  return cars;
}
