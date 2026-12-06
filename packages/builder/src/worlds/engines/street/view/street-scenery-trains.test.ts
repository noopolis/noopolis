import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { departureAt, passingTrains } from "../layout/city-map-trains.ts";
import { TRAIN_SETS } from "../three/train-sets.ts";
import { departureModel, sceneryTraffic, type TrainDressing } from "./street-scenery-trains.ts";
import { skins } from "../../../contract/skins.ts";

const trains = passingTrains(cityMap("amsterdam"));
const dressing: TrainDressing | undefined = skins.get("amsterdam")?.transport.train?.trains;

describe("sceneryTraffic", () => {
  it("draws every set the Amsterdam skin dresses its rail services as", () => {
    const seen = new Set<string>();
    trains.forEach((train, track) => {
      for (let number = 0; number < 12; number++) {
        const { service } = departureAt(train, number * train.headway);
        const model = departureModel(dressing, train, track, number, service);
        if (model) seen.add(model);
      }
    });
    const configured = new Set(Object.values(dressing ?? {}).flat());
    expect(configured.size).toBeGreaterThanOrEqual(5);
    expect(seen).toEqual(configured);
  });

  it("draws a standing train as all its cars, sharing one mesh per kind of car", () => {
    const train = trains[0]!;
    // Halfway through its first run the train stands at Centraal.
    let tick = 0, cars = sceneryTraffic([train], 0, dressing, .7).cars;
    for (; tick < train.headway; tick++) {
      cars = sceneryTraffic([train], tick, dressing, .7).cars;
      const before = sceneryTraffic([train], tick - 1, dressing, .7).cars;
      if (cars.length && before.length === cars.length && cars[0]!.at[0] === before[0]!.at[0]) break;
    }
    const model = departureModel(dressing, train, 0, 0, departureAt(train, tick).service)!;
    expect(cars).toHaveLength(TRAIN_SETS[model].cars);
    expect(new Set(cars.map((car) => car.mesh)).size).toBeLessThanOrEqual(5);
    for (const car of cars) expect(car.scale).toBeCloseTo(1 / 2.4);
  });

  it("falls back to one plain train pose where the skin dresses no sets", () => {
    const busy = [...Array(trains[0]!.headway).keys()].map((tick) => sceneryTraffic(trains, tick, undefined, .7));
    expect(busy.every(({ cars }) => cars.length === 0)).toBe(true);
    expect(busy.some(({ poses }) => poses.length > 0 && poses.every((pose) => pose.mode === "train" && pose.scale === .7))).toBe(true);
  });
});
