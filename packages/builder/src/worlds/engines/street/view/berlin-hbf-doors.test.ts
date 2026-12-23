import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinLook, skins } from "../../../core/index.ts";
import { hbfTrackOffset, hbfTrackPosition } from "../layout/berlin-hbf-tracks.ts";
import tracks from "../layout/berlin-hbf-tracks.json" with { type: "json" };
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { passingTrains } from "../layout/city-map-trains.ts";
import { hbfTrainSet } from "../three/berlin-hbf-sets.ts";
import { doorPositions } from "../three/train-car-mesh.ts";
import { carLength } from "../three/train-sets.ts";
import { placeConsist, type PlacedCar } from "../three/train-consist.ts";
import { sceneryStation } from "./street-scenery-trains.ts";
import type { TrainModel } from "@noopolis/model";

const map = cityMap("berlin"), frame = hauptbahnhofFrame(findHauptbahnhof(map)!);
const sides = Object.values(tracks.platforms).flatMap(({ north, south, ends }) =>
  [{ track: String(north[0]), gap: north[1]!, side: 1, ends }, { track: String(south[0]), gap: south[1]!, side: -1, ends }]);

/** Distance from each door of a car to the platform edge beside it, in metres. */
function doorGaps(car: PlacedCar): number[] {
  const c = Math.cos(car.heading), s = Math.sin(car.heading), half = car.set.width / 2;
  const local = (along: number, across: number): [number, number] => {
    const x = car.at[0]! + (along * c - across * s) / CITY_UNIT, z = car.at[2]! + (along * s + across * c) / CITY_UNIT;
    const [u, v] = frame.fromWorld(x, z);
    return hbfTrackPosition(u * CITY_UNIT, v * CITY_UNIT);
  };
  return doorPositions(car.set, carLength(car.set, car.index)).flatMap((along) => [half, -half].flatMap((across) => {
    const [a, off] = local(along, across), [, middle] = local(along, 0);
    return sides.filter(({ track, side, ends }) => a >= ends[0]! && a <= ends[1]! && Math.abs(hbfTrackOffset(track, a) - middle) < 1 &&
      Math.sign(off - middle) === side).map(({ track, gap, side }) => gap - (off - hbfTrackOffset(track, a)) * side);
  }));
}

describe("trains in Berlin Hauptbahnhof", () => {
  beforeAll(() => pinLook("detailed"));
  afterAll(() => pinLook(null));

  it("keeps every door of every train 3 to 15 cm from the platform edge and each car on its own rail height", () => {
    const settle = sceneryStation({ mapCity: "berlin" })!.settle;
    const models = new Set<TrainModel>(Object.values(skins.get("berlin")!.transport!["train"]!.trains!).flat());
    let doors = 0;
    for (const train of passingTrains(map)) for (const model of models) for (let front = 0; front < train.path.length; front += 25 / train.unit) {
      const cars = placeConsist(hbfTrainSet(model), train.path, front, train.reverse, train.unit, train.id, settle);
      for (const gap of cars.flatMap(doorGaps)) {
        doors++;
        expect(gap).toBeGreaterThan(0.025);
        expect(gap).toBeLessThan(0.155);
      }
      for (const car of cars) {
        const [s, t] = frame.fromWorld(car.at[0]!, car.at[2]!), [a] = hbfTrackPosition(s * CITY_UNIT, t * CITY_UNIT);
        if (a > -180 && a < 185) expect((car.at[1]! - GROUND_Y) * CITY_UNIT).toBeCloseTo(10, 1);
      }
    }
    expect(doors).toBeGreaterThan(500);
  });

  it("leaves the mapped rails alone in the other looks and cities", () => {
    pinLook("current");
    expect(sceneryStation({ mapCity: "berlin" })).toBeUndefined();
    pinLook("detailed");
    expect(sceneryStation({ mapCity: "amsterdam" })).toBeUndefined();
  });
});
