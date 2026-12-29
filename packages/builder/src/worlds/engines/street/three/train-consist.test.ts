import { describe, expect, it } from "vitest";
import { trainModels } from "@noopolis/model";
import { carKind, carPivots } from "./train-car-mesh.ts";
import { placeConsist, type Track } from "./train-consist.ts";
import { carCount, carLength, TRAIN_SETS } from "./train-sets.ts";

const UNIT = 2.4;
const straight: Track = { length: 400, atDistance: (d) => ({ at: [d, .5, 10] }) };
// A curve of 300 m radius about the origin, as tight as the line round Centraal.
const RADIUS = 300 / UNIT;
const curve: Track = { length: 400, atDistance: (d) => ({ at: [RADIUS * Math.cos(d / RADIUS), .5, RADIUS * Math.sin(d / RADIUS)] }) };

describe("placeConsist", () => {
  it("strings each set's cars nose to tail along the track", () => {
    for (const model of trainModels) {
      const set = TRAIN_SETS[model], cars = placeConsist(TRAIN_SETS[model], straight, 300, false, UNIT, model);
      expect(cars, model).toHaveLength(carCount(set));
      for (let i = 1; i < cars.length; i++) {
        const gap = cars[i - 1]!.at[0]! - cars[i]!.at[0]!;
        expect(gap * UNIT, model).toBeCloseTo((carLength(set, i - 1) + carLength(set, i)) / 2, 1);
      }
      // The leading cab heads along the run; the trailing one is turned round.
      expect(Math.cos(cars[0]!.heading), model).toBeCloseTo(1);
      expect(Math.cos(cars.at(-1)!.heading), model).toBeCloseTo(-1);
      expect(cars.every((car) => car.at[1] === .5 && car.at[2] === 10), model).toBe(true);
    }
  });

  it("keeps every car's bogies on the rails through a curve", () => {
    for (const model of trainModels) {
      const set = TRAIN_SETS[model];
      placeConsist(TRAIN_SETS[model], curve, 350, false, UNIT, model).forEach((car, index) => {
        const { role } = carKind(set, index), [c, s] = [Math.cos(car.heading), Math.sin(car.heading)];
        for (const pivot of carPivots(set, role, carLength(set, index))) {
          const x = car.at[0]! + c * pivot / UNIT, z = car.at[2]! + s * pivot / UNIT;
          expect(Math.abs(Math.hypot(x, z) - RADIUS), model + " car " + index).toBeLessThan(.01);
        }
      });
    }
  });

  it("runs a reversed set from the track's far end and leaves out cars past either end", () => {
    const cars = placeConsist(TRAIN_SETS["ns-virm"], straight, 30, true, UNIT, "t");
    expect(cars.length).toBeLessThan(TRAIN_SETS["ns-virm"].cars);
    expect(cars[0]!.at[0]).toBeGreaterThan(straight.length - 30);
    expect(Math.cos(cars[0]!.heading)).toBeCloseTo(-1);
  });
});
